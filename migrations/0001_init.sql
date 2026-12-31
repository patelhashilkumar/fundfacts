CREATE TABLE funds (
  code INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '',
  fund_house TEXT NOT NULL,
  category TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('direct', 'regular', 'unknown')),
  option TEXT NOT NULL CHECK (option IN ('growth', 'idcw', 'other', 'unknown')),
  isin TEXT,
  nav REAL NOT NULL,
  nav_date TEXT NOT NULL
);

CREATE TABLE nav_history (
  code INTEGER NOT NULL,
  nav_date TEXT NOT NULL,
  nav REAL NOT NULL,
  PRIMARY KEY (code, nav_date)
) WITHOUT ROWID;

CREATE TABLE load_runs (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  nav_date TEXT NOT NULL,
  rows_seen INTEGER NOT NULL,
  rows_written INTEGER NOT NULL,
  status TEXT NOT NULL,
  funds_total INTEGER NOT NULL,
  funds_active INTEGER NOT NULL,
  finished_at TEXT NOT NULL
);

CREATE TABLE usage (
  day TEXT PRIMARY KEY,
  calls INTEGER NOT NULL,
  rows_read INTEGER NOT NULL
) WITHOUT ROWID;

CREATE VIRTUAL TABLE funds_fts USING fts5(
  name, aliases, fund_house, content='funds', content_rowid='code', tokenize='unicode61'
);

CREATE TRIGGER funds_fts_insert AFTER INSERT ON funds BEGIN
  INSERT INTO funds_fts (rowid, name, aliases, fund_house)
  VALUES (new.code, new.name, new.aliases, new.fund_house);
END;

-- The WHEN line matters: without it every daily NAV change rewrites the search index.
CREATE TRIGGER funds_fts_update AFTER UPDATE OF name, aliases ON funds
WHEN old.name <> new.name OR old.aliases <> new.aliases
BEGIN
  INSERT INTO funds_fts (funds_fts, rowid, name, aliases, fund_house)
  VALUES ('delete', old.code, old.name, old.aliases, old.fund_house);
  INSERT INTO funds_fts (rowid, name, aliases, fund_house)
  VALUES (new.code, new.name, new.aliases, new.fund_house);
END;

CREATE TRIGGER funds_fts_delete AFTER DELETE ON funds BEGIN
  INSERT INTO funds_fts (funds_fts, rowid, name, aliases, fund_house)
  VALUES ('delete', old.code, old.name, old.aliases, old.fund_house);
END;
