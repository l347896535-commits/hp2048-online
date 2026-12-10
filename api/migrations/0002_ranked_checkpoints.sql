CREATE TABLE IF NOT EXISTS ranked_checkpoints (
    username TEXT PRIMARY KEY REFERENCES ranked(username) ON DELETE CASCADE,
    board TEXT NOT NULL,
    story TEXT,
    write_id TEXT
);

INSERT OR IGNORE INTO ranked_checkpoints (username, board, story)
SELECT username, board, story FROM ranked;
