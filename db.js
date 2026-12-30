'use strict';

const {DatabaseSync} = require('node:sqlite');

const CURRENT_SCHEMA_VERSION = 1;

/**
 * Apply connection-level settings and idempotent schema migrations.
 * Existing FinWise tables and tracker JSON are deliberately preserved.
 */
function initializeDatabase(db) {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Database schema ${version} is newer than this FinWise version supports`);
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        salt BLOB NOT NULL,
        hash BLOB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS trackers (
        user_id INTEGER PRIMARY KEY,
        revision INTEGER NOT NULL,
        state TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS login_attempts (
        key TEXT PRIMARY KEY,
        window_started INTEGER NOT NULL,
        attempts INTEGER NOT NULL CHECK (attempts >= 0)
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);
      CREATE INDEX IF NOT EXISTS idx_login_attempts_window ON login_attempts(window_started);
    `);

    db.prepare(`INSERT OR IGNORE INTO schema_migrations(version, applied_at)
      VALUES (?, ?)`)
      .run(CURRENT_SCHEMA_VERSION, new Date().toISOString());
    db.exec(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
    db.exec('COMMIT;');
  } catch (error) {
    try { db.exec('ROLLBACK;'); } catch {}
    throw error;
  }

  return db;
}

function openDatabase(filename) {
  const db = new DatabaseSync(filename);
  try {
    // WAL improves reader/writer concurrency for persistent databases.
    // SQLite in-memory databases do not support persistent WAL journaling.
    if (filename !== ':memory:' && !String(filename).startsWith('file::memory:')) {
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA synchronous = NORMAL;');
    }
    return initializeDatabase(db);
  } catch (error) {
    db.close();
    throw error;
  }
}

module.exports = {CURRENT_SCHEMA_VERSION, initializeDatabase, openDatabase};
