CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (issuer, subject)
);

-- The browser only holds opaque random tokens. The lookup keys are keyed hashes.
CREATE TABLE sign_ins (
  key_hash TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sign_ins_expiry ON sign_ins (expires_at);

CREATE TABLE sessions (
  key_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id),
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions (expires_at);

-- Each save inserts one immutable row. The primary key also indexes each
-- owner's projects in revision order for reopen and optimistic concurrency.
CREATE TABLE revisions (
  owner_id TEXT NOT NULL REFERENCES users (id),
  id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  title TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  document TEXT NOT NULL CHECK (json_valid(document)),
  PRIMARY KEY (owner_id, id, revision)
) WITHOUT ROWID;
