CREATE TABLE IF NOT EXISTS bestellungen (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id    TEXT NOT NULL UNIQUE,
  painting_id   INTEGER,
  titel         TEXT,
  betrag_cents  INTEGER,
  name          TEXT,
  email         TEXT,
  adresse       TEXT,
  mail_sent     INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS widerrufe (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  vertrag     TEXT NOT NULL,
  email       TEXT NOT NULL,
  mail_sent   INTEGER NOT NULL DEFAULT 0,
  eingang_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
