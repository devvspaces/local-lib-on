-- Sync v2: this device's copy of the synced library with a clock per field (see crdt.rs).
CREATE TABLE sync_mirror (
  tbl TEXT NOT NULL,
  key TEXT NOT NULL,
  row TEXT NOT NULL,
  PRIMARY KEY (tbl, key)
) WITHOUT ROWID;
