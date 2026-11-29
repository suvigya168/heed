import Database from "better-sqlite3";

export type DB = Database.Database;

/**
 * Schema migrations, applied in order and tracked with PRAGMA user_version.
 * All timestamps are epoch milliseconds (INTEGER).
 */
const MIGRATIONS: string[] = [
  /* 1: SPEC section 6, plus a sessions table */ `
  CREATE TABLE users (
    id          TEXT PRIMARY KEY,
    phone       TEXT NOT NULL UNIQUE,
    displayName TEXT,
    photoPath   TEXT,
    authMode    TEXT NOT NULL CHECK (authMode IN ('demo', 'verified')),
    createdAt   INTEGER NOT NULL
  );

  CREATE TABLE otps (
    id          TEXT PRIMARY KEY,
    phone       TEXT NOT NULL,
    codeHash    TEXT NOT NULL,
    salt        TEXT NOT NULL,
    expiresAt   INTEGER NOT NULL,
    attempts    INTEGER NOT NULL DEFAULT 0,
    consumedAt  INTEGER,
    createdAt   INTEGER NOT NULL
  );
  CREATE INDEX otps_phone ON otps (phone, createdAt);

  CREATE TABLE sessions (
    id          TEXT PRIMARY KEY,           -- sha256 of the cookie token; the token itself is never stored
    userId      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    createdAt   INTEGER NOT NULL,
    lastSeenAt  INTEGER NOT NULL,
    expiresAt   INTEGER NOT NULL
  );
  CREATE INDEX sessions_user ON sessions (userId);

  CREATE TABLE contacts (
    id          TEXT PRIMARY KEY,
    ownerId     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    phone       TEXT NOT NULL,
    createdAt   INTEGER NOT NULL,
    UNIQUE (ownerId, phone)
  );

  CREATE TABLE reminders (
    id          TEXT PRIMARY KEY,
    senderId    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipientId TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    audioPath   TEXT NOT NULL,
    mimeType    TEXT NOT NULL,
    durationMs  INTEGER NOT NULL,
    scheduledAt INTEGER NOT NULL,
    status      TEXT NOT NULL CHECK (status IN
                  ('Scheduled','Delivered','Played','Heeded','Missed','Interrupted','Ignored')),
    createdAt   INTEGER NOT NULL,
    heededAt    INTEGER
  );
  CREATE INDEX reminders_due ON reminders (status, scheduledAt);
  CREATE INDEX reminders_sender ON reminders (senderId);
  CREATE INDEX reminders_recipient ON reminders (recipientId);

  CREATE TABLE delivery_attempts (
    id                  TEXT PRIMARY KEY,
    reminderId          TEXT NOT NULL REFERENCES reminders (id) ON DELETE CASCADE,
    attemptNo           INTEGER NOT NULL,
    initiatedBy         TEXT NOT NULL CHECK (initiatedBy IN ('scheduler','sender','recipient')),
    notifiedAt          INTEGER,
    pushStatus          TEXT NOT NULL DEFAULT 'none' CHECK (pushStatus IN ('sent','unsupported','failed','none')),
    shownAt             INTEGER,
    answeredAt          INTEGER,
    outcome             TEXT,
    playbackCompletedAt INTEGER,
    closedAt            INTEGER,
    createdAt           INTEGER NOT NULL,
    UNIQUE (reminderId, attemptNo)
  );

  CREATE TABLE push_subscriptions (
    id          TEXT PRIMARY KEY,
    userId      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint    TEXT NOT NULL UNIQUE,
    keys        TEXT NOT NULL,
    createdAt   INTEGER NOT NULL
  );
  `,
  /* 2: idempotency key so a double-tapped upload never creates two reminders */ `
  ALTER TABLE reminders ADD COLUMN clientRequestId TEXT;
  CREATE UNIQUE INDEX reminders_client_request ON reminders (senderId, clientRequestId);
  `,
  /* 3: ringtone settings (JSON) that follow the user across devices */ `
  ALTER TABLE users ADD COLUMN ringtone TEXT;
  `,
  /* 4: the honest reason behind an attempt's pushStatus (e.g. "1 of 2 devices accepted", "410 gone") */ `
  ALTER TABLE delivery_attempts ADD COLUMN pushDetail TEXT;
  `,
  /* 5: appearance preference (system / light / dark), stored on the account */ `
  ALTER TABLE users ADD COLUMN theme TEXT;
  `,
  /* 6: interface language, stored on the account */ `
  ALTER TABLE users ADD COLUMN language TEXT;
  `,
];

export function openDb(file: string): DB {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  return db;
}

function migrate(db: DB): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
