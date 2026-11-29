CREATE TABLE guestbook_entry (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    page INTEGER NOT NULL CHECK (page >= 1),
    line INTEGER NOT NULL CHECK (line >= 0),
    line_count INTEGER NOT NULL CHECK (line_count BETWEEN 2 AND 4),

    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 30),
    note TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND 132),
    ink TEXT NOT NULL DEFAULT 'black' CHECK (ink IN ('black', 'blue', 'red', 'green')),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('approved', 'pending', 'rejected')),

    moderation_model TEXT,
    spam_score REAL CHECK (spam_score BETWEEN 0 AND 1),
    abuse_score REAL CHECK (abuse_score BETWEEN 0 AND 1),
    privacy_score REAL CHECK (privacy_score BETWEEN 0 AND 1),

    manually_override INTEGER NOT NULL DEFAULT 0 CHECK (manually_override IN (0, 1)),

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TEXT,

    CHECK (line + line_count <= 24)
);

CREATE INDEX guestbook_entry_page ON guestbook_entry (page, status, line);
