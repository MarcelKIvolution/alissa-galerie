CREATE TABLE IF NOT EXISTS paintings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  technique    TEXT    NOT NULL DEFAULT '',
  size         TEXT    NOT NULL DEFAULT '',
  price_cents  INTEGER NOT NULL,
  image_key    TEXT,            -- Schlüssel in R2 (hochgeladene Bilder)
  image_url    TEXT,            -- feste URL (nur Dummy-Bilder)
  sold         INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_paintings_created ON paintings(created_at DESC);
