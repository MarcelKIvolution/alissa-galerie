# Alissa Mämpel – Galerie (alissamaempel.com)

Cloudflare Worker mit Static Assets, D1 (Bilddaten) und R2 (Bilddateien).

- `/` → Galerie, neuestes Bild oben links, Klick öffnet die Detailansicht mit „Jetzt kaufen“
- `/admin` → Admin-Portal (Passwort): Bilder einstellen, bearbeiten, als verkauft markieren, löschen
- `/api/checkout` → startet den Stripe Checkout
- `/api/stripe-webhook` → markiert ein Bild nach erfolgreicher Zahlung automatisch als verkauft

## Einmalige Einrichtung

```bash
npm install
npx wrangler login

# 1. Datenbank anlegen → ausgegebene database_id in wrangler.jsonc eintragen
npx wrangler d1 create alissa-galerie

# 2. Bilder-Speicher anlegen
npx wrangler r2 bucket create alissa-galerie-bilder

# 3. Tabellen + 20 Dummy-Bilder anlegen
npm run db:remote

# 4. Admin-Zugang setzen
npx wrangler secret put ADMIN_PASSWORD      # das Admin-Passwort
npx wrangler secret put SESSION_SECRET      # langer Zufallswert, z. B. aus: openssl rand -hex 32

# 5. Veröffentlichen (Domain alissamaempel.com + www wird automatisch verbunden)
npm run deploy
```

Danach automatisch bei jedem Git-Push: Cloudflare Dashboard → Workers → alissa-galerie → Settings → Builds → GitHub-Repo verbinden.

## Stripe (wenn das Konto steht)

1. `npx wrangler secret put STRIPE_SECRET_KEY` (zum Testen `sk_test_…`, live `sk_live_…`)
2. Stripe Dashboard → Entwickler → Webhooks → Endpunkt hinzufügen:
   `https://alissamaempel.com/api/stripe-webhook`
   Ereignisse: `checkout.session.completed`, `checkout.session.async_payment_succeeded`
3. Signing Secret: `npx wrangler secret put STRIPE_WEBHOOK_SECRET` (`whsec_…`)

Bis dahin zeigt „Jetzt kaufen“ den Hinweis, dass die Online-Bezahlung noch nicht eingerichtet ist.

## Lokal entwickeln

```bash
cp .dev.vars.example .dev.vars     # Passwort lokal: lokal-testen
npm run db:local
npm run dev                         # http://localhost:8787  bzw. /admin
```

## Optional: zusätzlicher Schutz für /admin

Cloudflare Zero Trust → Access → Application für `alissamaempel.com/admin*` anlegen, Login per E-Mail-Code nur für eure Adressen. Dann muss man vor dem Passwort zusätzlich einen Code aus dem eigenen Postfach eingeben.

## Vor dem Live-Gang

- Rechtstexte in `public/impressum.html`, `datenschutz.html`, `widerruf.html`, `agb.html` füllen
- „Über mich“-Text in `public/index.html`
- Dummy-Bilder im Admin-Portal löschen („Alle Dummy-Bilder löschen“)
