const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const baseStyle = `
:root{--bg:#f6f3ee;--card:#fff;--ink:#1f1d1a;--muted:#6f6a62;--line:#e4ded4;--accent:#8a5a3b;--danger:#b3261e;--ok:#2e7d4f}
*{box-sizing:border-box}
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink)}
h1,h2{font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:500;letter-spacing:.01em}
button,input,textarea{font:inherit}
.btn{border:1px solid var(--ink);background:var(--ink);color:#fff;padding:.6rem 1.1rem;border-radius:999px;cursor:pointer}
.btn:hover{opacity:.88}
.btn.ghost{background:transparent;color:var(--ink)}
.btn.danger{background:var(--danger);border-color:var(--danger)}
.btn.small{padding:.3rem .8rem;font-size:13px}
input[type=text],input[type=password],textarea{width:100%;padding:.6rem .75rem;border:1px solid var(--line);border-radius:10px;background:#fff}
input:focus,textarea:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:transparent}
label{display:block;font-size:13px;color:var(--muted);margin:.8rem 0 .3rem}
`;

export function loginPage(env, error) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Anmelden · ${esc(env.SITE_NAME)}</title><style>${baseStyle}
.box{max-width:360px;margin:12vh auto;background:var(--card);padding:2rem;border-radius:18px;border:1px solid var(--line)}
.err{color:var(--danger);font-size:14px;margin-top:.8rem}
</style></head><body>
<form class="box" method="post" action="/admin/login">
  <h1 style="margin:0 0 .3rem">Admin</h1>
  <div style="color:var(--muted);font-size:14px">${esc(env.SITE_NAME)} · Galerie verwalten</div>
  <label for="pw">Passwort</label>
  <input id="pw" type="password" name="password" autocomplete="current-password" autofocus required>
  ${error ? `<div class="err">Passwort falsch.</div>` : ""}
  <button class="btn" style="width:100%;margin-top:1.2rem">Anmelden</button>
</form></body></html>`;
}

export function adminPage(env) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Admin · ${esc(env.SITE_NAME)}</title><style>${baseStyle}
header{display:flex;align-items:center;justify-content:space-between;padding:1rem clamp(1rem,4vw,2.5rem);border-bottom:1px solid var(--line);background:var(--card);position:sticky;top:0;z-index:5}
header h1{margin:0;font-size:1.4rem}
header nav{display:flex;gap:.6rem;align-items:center}
header a{color:var(--ink)}
main{display:grid;grid-template-columns:minmax(300px,400px) 1fr;gap:2rem;padding:2rem clamp(1rem,4vw,2.5rem);align-items:start}
@media(max-width:860px){main{grid-template-columns:1fr}}
.panel{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:1.5rem}
.panel h2{margin:0 0 .5rem;font-size:1.3rem}
.drop{border:2px dashed var(--line);border-radius:14px;padding:1.2rem;text-align:center;cursor:pointer;color:var(--muted);background:#fbfaf7;transition:.15s}
.drop.over{border-color:var(--accent);background:#f3ebe3}
.drop img{max-width:100%;max-height:260px;border-radius:8px;display:block;margin:0 auto}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:.8rem}
.actions{display:flex;gap:.6rem;margin-top:1.2rem;flex-wrap:wrap}
.msg{margin-top:.8rem;font-size:14px;min-height:1.2em}
.msg.err{color:var(--danger)}.msg.ok{color:var(--ok)}
.list{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:1rem}
.item{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
.item .thumb{aspect-ratio:4/3;background:#eee center/cover no-repeat;position:relative}
.item .badge{position:absolute;top:.5rem;left:.5rem;background:var(--ink);color:#fff;font-size:11px;padding:.15rem .5rem;border-radius:999px}
.item .badge.new{background:var(--accent)}
.item .body{padding:.75rem .85rem;flex:1}
.item .t{font-weight:600;line-height:1.3}
.item .p{color:var(--muted);font-size:14px}
.item .bar{display:flex;gap:.4rem;padding:0 .85rem .85rem;flex-wrap:wrap}
.count{color:var(--muted);font-size:14px;margin:0 0 1rem}
.toolbar{display:flex;justify-content:space-between;align-items:center;margin-bottom:.4rem;gap:1rem;flex-wrap:wrap}
</style></head><body>
<header>
  <h1>Galerie verwalten</h1>
  <nav><a href="/" target="_blank">Zur Galerie ↗</a><a class="btn ghost small" href="/admin/logout">Abmelden</a></nav>
</header>
<main>
  <section class="panel" id="formPanel">
    <h2 id="formTitle">Neues Bild einstellen</h2>
    <form id="form">
      <div class="drop" id="drop">
        <input type="file" id="file" accept="image/jpeg,image/png,image/webp" hidden>
        <div id="dropText">Foto hierher ziehen oder <u>auswählen</u><br><small>JPG, PNG oder WebP – wird automatisch verkleinert</small></div>
      </div>
      <label for="title">Titel *</label>
      <input type="text" id="title" required maxlength="120">
      <label for="description">Beschreibung</label>
      <textarea id="description" rows="4" maxlength="1500"></textarea>
      <div class="row2">
        <div><label for="technique">Technik</label><input type="text" id="technique" placeholder="Acryl auf Leinwand" maxlength="80"></div>
        <div><label for="size">Größe</label><input type="text" id="size" placeholder="40 × 50 cm" maxlength="40"></div>
      </div>
      <label for="price">Preis in € *</label>
      <input type="text" id="price" inputmode="decimal" placeholder="150" required>
      <div class="actions">
        <button class="btn" id="submit">Bild veröffentlichen</button>
        <button class="btn ghost" type="button" id="cancel" hidden>Abbrechen</button>
      </div>
      <div class="msg" id="msg"></div>
    </form>
  </section>

  <section>
    <div class="toolbar">
      <h2 style="margin:0">Alle Bilder</h2>
      <button class="btn ghost small" id="delDummies" hidden>Alle Dummy-Bilder löschen</button>
    </div>
    <p class="count" id="count"></p>
    <div class="list" id="list"></div>
  </section>
</main>

<script>
const $ = (s) => document.querySelector(s);
const eur = (c) => (c/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
let blob = null, editId = null, items = [];

/* ---------- Bildauswahl + Verkleinerung ---------- */
const drop = $("#drop"), fileIn = $("#file");
drop.onclick = () => fileIn.click();
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]); };
fileIn.onchange = () => fileIn.files[0] && pick(fileIn.files[0]);

async function pick(file) {
  if (!/^image\\//.test(file.type)) return say("Bitte eine Bilddatei wählen.", true);
  say("Bild wird vorbereitet …");
  const bmp = await createImageBitmap(file);
  const max = 2400, s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
  $("#dropText").innerHTML = "";
  const img = new Image(); img.src = URL.createObjectURL(blob); $("#dropText").append(img);
  if (!$("#title").value) $("#title").value = file.name.replace(/\\.[^.]+$/, "").replace(/[_-]+/g, " ");
  say("");
}

function say(t, err) { const m = $("#msg"); m.textContent = t; m.className = "msg" + (err ? " err" : t ? " ok" : ""); }

/* ---------- Speichern ---------- */
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  const f = { title: $("#title").value, description: $("#description").value, technique: $("#technique").value, size: $("#size").value, price: $("#price").value };
  $("#submit").disabled = true;
  try {
    let res;
    if (editId) {
      res = await fetch("/api/admin/paintings/" + editId, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify(f) });
    } else {
      if (!blob) throw new Error("Bitte zuerst ein Foto auswählen.");
      const fd = new FormData();
      Object.entries(f).forEach(([k, v]) => fd.append(k, v));
      fd.append("image", blob, "bild.jpg");
      say("Wird hochgeladen …");
      res = await fetch("/api/admin/paintings", { method: "POST", body: fd });
    }
    const data = await res.json();
    if (res.status === 401) return location.reload();
    if (!res.ok) throw new Error(data.error || "Fehler");
    say(editId ? "Gespeichert." : "Veröffentlicht – steht jetzt oben links in der Galerie.");
    resetForm(true);
    load();
  } catch (err) { say(err.message, true); }
  finally { $("#submit").disabled = false; }
};

function resetForm(keepMsg) {
  $("#form").reset(); blob = null; editId = null; fileIn.value = "";
  $("#dropText").innerHTML = 'Foto hierher ziehen oder <u>auswählen</u><br><small>JPG, PNG oder WebP – wird automatisch verkleinert</small>';
  drop.hidden = false; $("#cancel").hidden = true;
  $("#formTitle").textContent = "Neues Bild einstellen"; $("#submit").textContent = "Bild veröffentlichen";
  if (!keepMsg) say("");
}
$("#cancel").onclick = () => resetForm();

function startEdit(p) {
  editId = p.id; drop.hidden = true; $("#cancel").hidden = false;
  $("#formTitle").textContent = "Bild bearbeiten"; $("#submit").textContent = "Änderungen speichern";
  $("#title").value = p.title; $("#description").value = p.description; $("#technique").value = p.technique;
  $("#size").value = p.size; $("#price").value = String(p.price_cents/100).replace(".", ",");
  say(""); $("#formPanel").scrollIntoView({behavior:"smooth"});
}

/* ---------- Liste ---------- */
async function load() {
  const res = await fetch("/api/admin/paintings");
  if (res.status === 401) return location.reload();
  items = await res.json();
  const dummies = items.filter((p) => p.image && p.image.startsWith("/dummy/"));
  $("#delDummies").hidden = !dummies.length;
  $("#count").textContent = items.length + " Bilder · " + items.filter(p=>p.sold).length + " verkauft" + (dummies.length ? " · " + dummies.length + " Dummys" : "");
  const list = $("#list"); list.innerHTML = "";
  items.forEach((p, i) => {
    const el = document.createElement("div"); el.className = "item";
    el.innerHTML = '<div class="thumb"></div><div class="body"><div class="t"></div><div class="p"></div></div><div class="bar"></div>';
    el.querySelector(".thumb").style.backgroundImage = "url('" + p.image + "')";
    if (i === 0) el.querySelector(".thumb").insertAdjacentHTML("beforeend", '<span class="badge new">Neuestes</span>');
    else if (p.sold) el.querySelector(".thumb").insertAdjacentHTML("beforeend", '<span class="badge">Verkauft</span>');
    el.querySelector(".t").textContent = p.title;
    el.querySelector(".p").textContent = eur(p.price_cents) + (p.sold ? " · verkauft" : "");
    const bar = el.querySelector(".bar");
    bar.append(
      btn("Bearbeiten", "ghost", () => startEdit(p)),
      btn(p.sold ? "Wieder verfügbar" : "Als verkauft", "ghost", () => patch(p.id, { sold: !p.sold })),
      btn("Löschen", "danger", () => del(p))
    );
    list.append(el);
  });
}

function btn(t, cls, fn) { const b = document.createElement("button"); b.className = "btn small " + cls; b.textContent = t; b.onclick = fn; return b; }

async function patch(id, body) {
  await fetch("/api/admin/paintings/" + id, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify(body) });
  load();
}
async function del(p, silent) {
  if (!silent && !confirm('„' + p.title + '“ wirklich löschen? Das kann nicht rückgängig gemacht werden.')) return;
  await fetch("/api/admin/paintings/" + p.id, { method: "DELETE" });
  if (editId === p.id) resetForm();
  if (!silent) load();
}
$("#delDummies").onclick = async () => {
  const d = items.filter((p) => p.image && p.image.startsWith("/dummy/"));
  if (!confirm("Alle " + d.length + " Dummy-Bilder löschen?")) return;
  for (const p of d) await del(p, true);
  load();
};

load();
</script></body></html>`;
}
