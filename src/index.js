import { adminPage, loginPage } from "./admin-html.js";

const SESSION_COOKIE = "galerie_admin";
const SESSION_DAYS = 7;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method;

    try {
      // ---------- Öffentliche API ----------
      if (pathname === "/api/paintings" && method === "GET") return await listPublic(env);
      if (pathname === "/api/checkout" && method === "POST") return await checkout(request, env, url);
      if (pathname === "/api/stripe-webhook" && method === "POST") return await stripeWebhook(request, env);
      if (pathname.startsWith("/img/") && method === "GET") return await serveImage(pathname, env);
      if (pathname === "/api/widerruf" && method === "POST") return await widerruf(request, env, url);

      // ---------- Admin: Login ----------
      if (pathname === "/admin/login" && method === "POST") return await login(request, env);
      if (pathname === "/admin/logout") return logout();

      if (pathname === "/admin" || pathname === "/admin/") {
        const ok = await isAuthed(request, env);
        return html(ok ? adminPage(env) : loginPage(env, url.searchParams.has("fehler")));
      }

      // ---------- Admin-API (nur eingeloggt) ----------
      if (pathname.startsWith("/api/admin/")) {
        if (!(await isAuthed(request, env))) return json({ error: "Nicht angemeldet" }, 401);
        return await adminApi(request, env, pathname, method);
      }

      if (pathname.startsWith("/admin")) return new Response("Nicht gefunden", { status: 404 });

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      return json({ error: "Interner Fehler: " + (err?.message || err) }, 500);
    }
  },
};

/* ===================== Öffentlich ===================== */

async function listPublic(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, title, description, technique, size, price_cents, image_key, image_url, sold, created_at
       FROM paintings ORDER BY created_at DESC, id DESC`
  ).all();
  return json(results.map(toPublic), 200, { "Cache-Control": "no-store" });
}

function toPublic(p) {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    technique: p.technique,
    size: p.size,
    price_cents: p.price_cents,
    sold: !!p.sold,
    image: p.image_key ? `/img/${p.image_key}` : p.image_url,
    created_at: p.created_at,
  };
}

async function serveImage(pathname, env) {
  const key = decodeURIComponent(pathname.slice("/img/".length));
  if (!/^[a-zA-Z0-9._-]+$/.test(key)) return new Response("Ungültig", { status: 400 });
  const obj = await env.IMAGES.get(key);
  if (!obj) return new Response("Nicht gefunden", { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(obj.body, { headers });
}

/* ===================== Stripe ===================== */

async function checkout(request, env, url) {
  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: "Die Online-Bezahlung ist noch nicht eingerichtet." }, 503);
  }
  const sk = String(env.STRIPE_SECRET_KEY).trim();
  if (!/^(sk|rk)_(test|live)_[A-Za-z0-9]{20,}$/.test(sk)) {
    return json({ error: `Stripe-Schlüssel ungültig (Länge ${sk.length}, beginnt mit "${sk.slice(0, 8)}"). Bitte den vollständigen Geheimschlüssel neu hinterlegen.` }, 500);
  }
  const { id } = await request.json().catch(() => ({}));
  const p = await env.DB.prepare("SELECT * FROM paintings WHERE id = ?").bind(Number(id)).first();
  if (!p) return json({ error: "Bild nicht gefunden" }, 404);
  if (p.sold) return json({ error: "Dieses Bild ist leider schon verkauft." }, 409);

  const origin = url.origin;
  const imageUrl = origin + (p.image_key ? `/img/${p.image_key}` : p.image_url);
  const countries = (env.SHIPPING_COUNTRIES || "DE").split(",").map((s) => s.trim());

  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("locale", "de");
  form.set("success_url", `${origin}/?danke=${p.id}`);
  form.set("cancel_url", `${origin}/?bild=${p.id}`);
  form.set("line_items[0][quantity]", "1");
  form.set("line_items[0][price_data][currency]", "eur");
  form.set("line_items[0][price_data][unit_amount]", String(p.price_cents));
  form.set("line_items[0][price_data][product_data][name]", p.title);
  if (p.description) form.set("line_items[0][price_data][product_data][description]", p.description.slice(0, 500));
  if (!imageUrl.endsWith(".svg")) form.set("line_items[0][price_data][product_data][images][0]", imageUrl);
  countries.forEach((c, i) => form.set(`shipping_address_collection[allowed_countries][${i}]`, c));
  form.set("phone_number_collection[enabled]", "true");
  form.set(
    "custom_text[submit][message]",
    `Es gelten die AGB (${origin}/agb.html). Widerrufsbelehrung: ${origin}/widerruf.html. Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.`
  );
  form.set("metadata[painting_id]", String(p.id));
  form.set("payment_intent_data[metadata][painting_id]", String(p.id));
  // Checkout läuft nach 35 Minuten ab (Stripe verlangt mind. 30 Minuten)
  form.set("expires_at", String(Math.floor(Date.now() / 1000) + 35 * 60));

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sk}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form,
  });
  const raw = await res.text();
  let data = {};
  try { data = JSON.parse(raw); } catch {}
  if (!res.ok) {
    console.error("Stripe-Fehler", res.status, raw);
    const msg = data.error?.message || raw.slice(0, 300) || res.status;
    return json({ error: "Bezahlung konnte nicht gestartet werden: " + msg }, 502);
  }
  return json({ url: data.url });
}

async function stripeWebhook(request, env) {
  const body = await request.text();
  const sig = request.headers.get("Stripe-Signature") || "";
  if (!env.STRIPE_WEBHOOK_SECRET || !(await verifyStripe(body, sig, String(env.STRIPE_WEBHOOK_SECRET).trim()))) {
    return new Response("Signatur ungültig", { status: 400 });
  }
  const event = JSON.parse(body);
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object;
    const paid = s.payment_status === "paid" || event.type === "checkout.session.async_payment_succeeded";
    const id = Number(s.metadata?.painting_id);
    if (paid && id) {
      await env.DB.prepare("UPDATE paintings SET sold = 1 WHERE id = ?").bind(id).run();
      try {
        await bestellbestaetigung(s, id, env, new URL(request.url).origin);
      } catch (e) {
        console.error("Bestellbestätigung fehlgeschlagen", e);
      }
    }
  }
  return new Response("ok");
}

async function verifyStripe(payload, header, secret) {
  const parts = Object.fromEntries(
    header.split(",").map((kv) => {
      const i = kv.indexOf("=");
      return [kv.slice(0, i), kv.slice(i + 1)];
    })
  );
  const t = parts.t;
  const v1s = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !v1s.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // max. 5 Minuten alt
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return v1s.some((v) => safeEqual(v, expected));
}


/* ===================== Bestellbestätigung ===================== */

async function bestellbestaetigung(s, paintingId, env, origin) {
  const c = s.customer_details || {};
  const ship = s.collected_information?.shipping_details || s.shipping_details || {};
  const a = ship.address || c.address || {};
  const name = ship.name || c.name || "";
  const adresse = [name, a.line1, a.line2, `${a.postal_code || ""} ${a.city || ""}`.trim(), a.country].filter(Boolean).join(", ");
  const p = await env.DB.prepare("SELECT * FROM paintings WHERE id = ?").bind(paintingId).first();
  const titel = p?.title || `Bild Nr. ${paintingId}`;

  // Idempotent: Stripe kann Webhooks mehrfach senden
  const ins = await env.DB.prepare(
    `INSERT OR IGNORE INTO bestellungen (session_id, painting_id, titel, betrag_cents, name, email, adresse)
     VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`
  ).bind(s.id, paintingId, titel, s.amount_total ?? p?.price_cents ?? 0, name, c.email || "", adresse).first();
  if (!ins || !c.email) return;

  const nr = `${new Date().getFullYear()}-${String(ins.id).padStart(4, "0")}`;
  const [agb, wb] = await Promise.all([legalText(env, origin, "/agb.html"), legalText(env, origin, "/widerruf.html")]);

  const text = `Hallo ${name || ""},

vielen Dank für deinen Kauf! Hiermit bestätige ich deine Bestellung und nehme sie an.

BESTELLUNG NR. ${nr}
Datum: ${berlinZeit(new Date())}

Arbeit:     ${titel}
${[p?.technique, p?.size].filter(Boolean).join(" · ")}
Preis:      ${eur(s.amount_total ?? p?.price_cents ?? 0)} (Endpreis inkl. versichertem Versand)
            Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.
Zahlung:    bezahlt über Stripe
Lieferung an: ${adresse}

Ich verpacke das Bild sorgfältig und versende es versichert innerhalb von 5 Werktagen. Sobald es unterwegs ist, melde ich mich.

Widerruf: Du kannst den Vertrag als Verbraucher innerhalb von 14 Tagen nach Erhalt widerrufen – z. B. online unter ${origin}/widerruf.html oder per E-Mail an ${env.MAIL_FROM}. Einzelheiten unten in der Widerrufsbelehrung.

Herzliche Grüße
Alissa Mämpel
${origin}

Alissa Mämpel · Lohäckerstrasse 26 · 78078 Niedereschach · ${env.MAIL_FROM}

======================================================================
${wb}

======================================================================
${agb}
`;

  const ok = await sendMail(env, {
    to: c.email,
    subject: `Bestellbestätigung Nr. ${nr} – ${titel}`,
    text,
    replyTo: env.MAIL_FROM,
  });
  // Kopie an Alissa
  await sendMail(env, {
    to: env.CONTACT_EMAIL,
    subject: `Neuer Verkauf: ${titel} (Nr. ${nr})`,
    text: `Verkauft: ${titel}\nPreis: ${eur(s.amount_total ?? 0)}\nKäufer: ${name} <${c.email}>\nTelefon: ${c.phone || "–"}\nLieferadresse: ${adresse}\n\nBestätigung an Kunden gesendet: ${ok ? "ja" : "NEIN – bitte manuell senden"}`,
  });
  if (ok) await env.DB.prepare("UPDATE bestellungen SET mail_sent = 1 WHERE id = ?").bind(ins.id).run();
}

/* ===================== Online-Widerruf (§ 356a BGB) ===================== */

async function widerruf(request, env, url) {
  const b = await request.json().catch(() => ({}));
  if (b.website) return json({ error: "Ungültige Anfrage" }, 400); // Spam-Falle
  const name = String(b.name || "").trim().slice(0, 120);
  const vertrag = String(b.vertrag || "").trim().slice(0, 600);
  const email = String(b.email || "").trim().slice(0, 200);
  if (!name || !vertrag) return json({ error: "Bitte Name und Angaben zum Vertrag ausfüllen." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Bitte eine gültige E-Mail-Adresse angeben." }, 400);

  const now = new Date();
  const eingang = berlinZeit(now);
  const row = await env.DB.prepare(
    "INSERT INTO widerrufe (name, vertrag, email, eingang_at) VALUES (?, ?, ?, ?) RETURNING id"
  ).bind(name, vertrag, email, now.toISOString()).first();

  const inhalt = `Name: ${name}\nVertrag: ${vertrag}\nE-Mail: ${email}`;
  const mailSent = await sendMail(env, {
    to: email,
    subject: "Eingangsbestätigung Ihres Widerrufs",
    replyTo: env.MAIL_FROM,
    text: `Guten Tag ${name},

hiermit bestätige ich den Eingang Ihrer Widerrufserklärung, die Sie über die Online-Widerrufsfunktion auf ${url.origin} abgegeben haben.

Eingegangen am: ${eingang}

Inhalt Ihrer Widerrufserklärung:
Hiermit widerrufe ich den folgenden Vertrag:
${inhalt}

Ich melde mich in Kürze mit den weiteren Schritten (Rücksendung, Rückzahlung) bei Ihnen.

Mit freundlichen Grüßen
Alissa Mämpel
Lohäckerstrasse 26 · 78078 Niedereschach · ${env.MAIL_FROM}
`,
  });
  await sendMail(env, {
    to: env.CONTACT_EMAIL,
    subject: `WIDERRUF eingegangen: ${name}`,
    text: `Über die Website ist ein Widerruf eingegangen.\n\nEingang: ${eingang}\n${inhalt}\n\nEingangsbestätigung an Kunden gesendet: ${mailSent ? "ja" : "NEIN – bitte manuell senden!"}`,
  });
  if (mailSent) await env.DB.prepare("UPDATE widerrufe SET mail_sent = 1 WHERE id = ?").bind(row.id).run();

  return json({ ok: true, eingang, name, vertrag, email, mailSent });
}

/* ===================== E-Mail ===================== */

async function sendMail(env, { to, subject, text, replyTo }) {
  try {
    if (env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${String(env.RESEND_API_KEY).trim()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: `Alissa Mämpel <${env.MAIL_FROM}>`, to: [to], subject, text, reply_to: replyTo }),
      });
      if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
      return true;
    }
    if (env.EMAIL) {
      await env.EMAIL.send({
        to,
        from: { email: env.MAIL_FROM, name: "Alissa Mämpel" },
        subject,
        text,
        ...(replyTo ? { replyTo } : {}),
      });
      return true;
    }
    console.error("Kein E-Mail-Versand konfiguriert");
    return false;
  } catch (e) {
    console.error("E-Mail-Versand fehlgeschlagen", e?.message || e);
    return false;
  }
}

async function legalText(env, origin, path) {
  const res = await env.ASSETS.fetch(new Request(origin + path));
  const html = await res.text();
  const m = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  return (m ? m[1] : html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<section class="w-online"[\s\S]*?<\/section>/gi, "")
    .replace(/<h1[^>]*>/gi, "\n").replace(/<\/h1>/gi, "\n" + "=".repeat(40) + "\n")
    .replace(/<h2[^>]*>/gi, "\n").replace(/<\/h2>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ").replace(/<\/(p|li|div)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function berlinZeit(d) {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(d) + " Uhr";
}

function eur(cents) {
  return (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

/* ===================== Admin ===================== */

async function adminApi(request, env, pathname, method) {
  if (pathname === "/api/admin/paintings" && method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT * FROM paintings ORDER BY created_at DESC, id DESC"
    ).all();
    return json(results.map(toPublic));
  }

  if (pathname === "/api/admin/paintings" && method === "POST") {
    const fd = await request.formData();
    const file = fd.get("image");
    const title = String(fd.get("title") || "").trim();
    const price = parsePrice(fd.get("price"));
    if (!title) return json({ error: "Titel fehlt" }, 400);
    if (price === null) return json({ error: "Preis ungültig" }, 400);
    if (!file || typeof file === "string" || !file.size) return json({ error: "Bild fehlt" }, 400);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return json({ error: "Nur JPG, PNG oder WebP" }, 400);
    if (file.size > 15 * 1024 * 1024) return json({ error: "Bild zu groß (max. 15 MB)" }, 400);

    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[file.type];
    const key = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    await env.IMAGES.put(key, file.stream(), { httpMetadata: { contentType: file.type } });

    const row = await env.DB.prepare(
      `INSERT INTO paintings (title, description, technique, size, price_cents, image_key)
       VALUES (?, ?, ?, ?, ?, ?) RETURNING *`
    )
      .bind(
        title,
        String(fd.get("description") || "").trim(),
        String(fd.get("technique") || "").trim(),
        String(fd.get("size") || "").trim(),
        price,
        key
      )
      .first();
    return json(toPublic(row), 201);
  }

  const m = pathname.match(/^\/api\/admin\/paintings\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    const p = await env.DB.prepare("SELECT * FROM paintings WHERE id = ?").bind(id).first();
    if (!p) return json({ error: "Nicht gefunden" }, 404);

    if (method === "DELETE") {
      if (p.image_key) await env.IMAGES.delete(p.image_key);
      await env.DB.prepare("DELETE FROM paintings WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }

    if (method === "PATCH") {
      const b = await request.json().catch(() => ({}));
      const f = {
        title: b.title !== undefined ? String(b.title).trim() : p.title,
        description: b.description !== undefined ? String(b.description).trim() : p.description,
        technique: b.technique !== undefined ? String(b.technique).trim() : p.technique,
        size: b.size !== undefined ? String(b.size).trim() : p.size,
        price_cents: b.price !== undefined ? parsePrice(b.price) : p.price_cents,
        sold: b.sold !== undefined ? (b.sold ? 1 : 0) : p.sold,
      };
      if (!f.title) return json({ error: "Titel fehlt" }, 400);
      if (f.price_cents === null) return json({ error: "Preis ungültig" }, 400);
      const row = await env.DB.prepare(
        `UPDATE paintings SET title=?, description=?, technique=?, size=?, price_cents=?, sold=?
          WHERE id=? RETURNING *`
      )
        .bind(f.title, f.description, f.technique, f.size, f.price_cents, f.sold, id)
        .first();
      return json(toPublic(row));
    }
  }

  return json({ error: "Nicht gefunden" }, 404);
}

function parsePrice(v) {
  const n = Number(String(v ?? "").replace(/\s|€/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 1 || n > 100000) return null;
  return Math.round(n * 100);
}

/* ===================== Login / Session ===================== */

async function login(request, env) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return new Response("ADMIN_PASSWORD und SESSION_SECRET sind nicht gesetzt.", { status: 500 });
  }
  const fd = await request.formData();
  const pw = String(fd.get("password") || "");
  // kleine Bremse gegen Durchprobieren
  await new Promise((r) => setTimeout(r, 600));
  const a = await hmacHex(env.SESSION_SECRET, pw);
  const b = await hmacHex(env.SESSION_SECRET, env.ADMIN_PASSWORD);
  if (!safeEqual(a, b)) return redirect("/admin?fehler");

  const exp = Date.now() + SESSION_DAYS * 864e5;
  const token = `${exp}.${await hmacHex(env.SESSION_SECRET, `admin.${exp}`)}`;
  return redirect("/admin", {
    "Set-Cookie": `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}`,
  });
}

function logout() {
  return redirect("/admin", {
    "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
  });
}

async function isAuthed(request, env) {
  if (!env.SESSION_SECRET) return false;
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  if (!m) return false;
  const [exp, sig] = m[1].split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmacHex(env.SESSION_SECRET, `admin.${exp}`));
}

/* ===================== Helfer ===================== */

async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

function html(body) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "X-Robots-Tag": "noindex",
    },
  });
}

function redirect(to, headers = {}) {
  return new Response(null, { status: 303, headers: { Location: to, ...headers } });
}
