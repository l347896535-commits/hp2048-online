CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    salt TEXT NOT NULL,
    pin_digest TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS limits (
    key TEXT PRIMARY KEY,
    until_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS limits_expiry ON limits(until_at);
CREATE TABLE IF NOT EXISTS ranked (
    username TEXT PRIMARY KEY REFERENCES users(username) ON DELETE CASCADE,
    board TEXT NOT NULL,
    run_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    story TEXT,
    story_revision INTEGER NOT NULL DEFAULT 0,
    story_write TEXT,
    best INTEGER NOT NULL DEFAULT 0,
    best_at INTEGER
);
CREATE INDEX IF NOT EXISTS ranked_top ON ranked(best DESC, best_at, username) WHERE best > 0;
CREATE TABLE IF NOT EXISTS practice (
    username TEXT PRIMARY KEY REFERENCES users(username) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    state TEXT NOT NULL,
    write_id TEXT NOT NULL
);
