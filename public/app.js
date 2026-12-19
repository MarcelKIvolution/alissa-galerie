const grid = document.getElementById("galerie");
const dlg = document.getElementById("detail");
const eur = (c) => (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
let paintings = [];
let current = null;

document.getElementById("year").textContent = new Date().getFullYear();

async function load() {
  try {
    const res = await fetch("/api/paintings");
    paintings = await res.json();
    render();
    const q = new URLSearchParams(location.search);
    if (q.has("danke")) showThanks(Number(q.get("danke")));
    else if (q.has("bild")) open(Number(q.get("bild")), false);
  } catch {
    grid.innerHTML = '<p class="loading">Die Bilder konnten nicht geladen werden. Bitte später noch einmal versuchen.</p>';
  }
}

function render() {
  grid.innerHTML = "";
  if (!paintings.length) {
    grid.innerHTML = '<p class="loading">Bald gibt es hier neue Bilder.</p>';
    return;
  }
  paintings.forEach((p, i) => {
    const b = document.createElement("button");
    b.className = "card" + (p.sold ? " sold" : "");
    b.setAttribute("aria-label", `${p.title}, ${p.sold ? "verkauft" : eur(p.price_cents)}`);
    b.innerHTML = '<div class="frame"><img loading="lazy" alt=""></div><div class="cap"><span class="t"></span><span class="p"></span></div>';
    const img = b.querySelector("img");
    img.src = p.image;
    img.alt = p.title;
    b.querySelector(".t").textContent = p.title;
    const price = b.querySelector(".p");
    if (p.sold) price.innerHTML = '<span class="dot"></span>Verkauft';
    else price.textContent = eur(p.price_cents);
    if (i === 0 && !p.sold) b.querySelector(".frame").insertAdjacentHTML("beforeend", '<span class="tag new">Neu</span>');
    b.onclick = () => open(p.id);
    grid.append(b);
  });
}

function open(id, push = true) {
  const p = paintings.find((x) => x.id === id);
  if (!p) return;
  current = p;
  dlg.querySelector(".detail-img img").src = p.image;
  dlg.querySelector(".detail-img img").alt = p.title;
  dlg.querySelector(".d-title").textContent = p.title;
  dlg.querySelector(".d-meta").textContent = [p.technique, p.size].filter(Boolean).join(" · ");
  dlg.querySelector(".d-desc").textContent = p.description;
  dlg.querySelector(".d-price").textContent = p.sold ? "Verkauft" : eur(p.price_cents);
  const buy = dlg.querySelector(".buy");
  buy.disabled = p.sold;
  buy.textContent = p.sold ? "Leider schon vergeben" : "Jetzt kaufen";
  dlg.querySelector(".d-hint").hidden = p.sold;
  dlg.querySelector(".d-tax").hidden = p.sold;
  dlg.querySelector(".d-err").hidden = true;
  if (push) history.pushState(null, "", `?bild=${p.id}`);
  if (!dlg.open) dlg.showModal();
}

function close() {
  dlg.close();
}
dlg.addEventListener("close", () => {
  if (location.search.includes("bild=")) history.pushState(null, "", location.pathname);
});
dlg.querySelector(".close").onclick = close;
dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
window.addEventListener("popstate", () => {
  const id = Number(new URLSearchParams(location.search).get("bild"));
  if (id) open(id, false);
  else if (dlg.open) dlg.close();
});

dlg.querySelector(".buy").onclick = async () => {
  if (!current || current.sold) return;
  const btn = dlg.querySelector(".buy");
  const err = dlg.querySelector(".d-err");
  btn.disabled = true;
  btn.textContent = "Weiter zur Bezahlung …";
  err.hidden = true;
  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: current.id }),
    });
    const data = await res.json().catch(() => ({ error: `Serverfehler (${res.status})` }));
    if (!res.ok) throw new Error(data.error || "Fehler");
    location.href = data.url;
  } catch (e) {
    err.textContent = e.message;
    err.hidden = false;
    btn.disabled = false;
    btn.textContent = "Jetzt kaufen";
  }
};

function showThanks(id) {
  const p = paintings.find((x) => x.id === id);
  const n = document.getElementById("notice");
  n.textContent = `Vielen Dank für deinen Kauf${p ? ` von „${p.title}“` : ""}! Du bekommst gleich eine Bestätigung per E-Mail. Das Bild wird sorgfältig verpackt und verschickt.`;
  n.hidden = false;
  history.replaceState(null, "", location.pathname);
}

load();
