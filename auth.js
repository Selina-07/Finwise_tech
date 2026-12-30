// Account and session management using built-in Node.js modules.
"use strict";

const crypto = require("node:crypto");
const { promisify } = require("node:util");
const scrypt = promisify(crypto.scrypt);

const WEEK = 7 * 24 * 60 * 60 * 1000;
const WINDOW = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");
const rateLimitKey = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");

function createAuth(db, { secure = false, now = Date.now } = {}) {
  // Keep createAuth independently usable by the existing tests and utilities.
  db.exec(`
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
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_attempts (
      key TEXT PRIMARY KEY,
      window_started INTEGER NOT NULL,
      attempts INTEGER NOT NULL CHECK (attempts >= 0)
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);
    CREATE INDEX IF NOT EXISTS idx_login_attempts_window ON login_attempts(window_started);
  `);

  const tokenOf = (req) =>
    /(?:^|;\s*)finwise_session=([a-f0-9]{64})(?:;|$)/.exec(
      req.headers.cookie || "",
    )?.[1];

  const cookie = (value, seconds) =>
    `finwise_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}` +
    (secure ? "; Secure" : "");

  function currentUser(req) {
    const token = tokenOf(req);
    if (!token) return null;
    return (
      db
        .prepare(
          `
      SELECT users.id, users.name, users.email
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token = ? AND sessions.expires > ?
    `,
        )
        .get(hashToken(token), now()) || null
    );
  }

  function createSession(userId) {
    const timestamp = now();
    const token = crypto.randomBytes(32).toString("hex");
    db.prepare("DELETE FROM sessions WHERE expires <= ?").run(timestamp);
    db.prepare("DELETE FROM login_attempts WHERE window_started < ?").run(
      timestamp - 24 * 60 * 60 * 1000,
    );
    db.prepare(
      "INSERT INTO sessions(token, user_id, expires) VALUES (?, ?, ?)",
    ).run(hashToken(token), userId, timestamp + WEEK);
    return token;
  }

  function setSessionCookie(res, token) {
    res.setHeader("Set-Cookie", cookie(token, WEEK / 1000));
  }

  function recordLoginAttempt(key, timestamp) {
    const expiredBefore = timestamp - WINDOW;
    db.prepare(
      `
      INSERT INTO login_attempts(key, window_started, attempts)
      VALUES (?, ?, 1)
      ON CONFLICT(key) DO UPDATE SET
        window_started = CASE
          WHEN login_attempts.window_started <= ? THEN excluded.window_started
          ELSE login_attempts.window_started
        END,
        attempts = CASE
          WHEN login_attempts.window_started <= ? THEN 1
          ELSE login_attempts.attempts + 1
        END
    `,
    ).run(key, timestamp, expiredBefore, expiredBefore);
    return db
      .prepare("SELECT attempts FROM login_attempts WHERE key = ?")
      .get(key).attempts;
  }

  async function register(res, body) {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (name.length < 2 || name.length > 80)
      return [400, "Enter your full name"];
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return [400, "Enter a valid email"];
    }
    if (
      password.length < 8 ||
      password.length > 128 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password)
    ) {
      return [
        400,
        "Password needs 8+ characters with an uppercase letter, a lowercase letter and a number",
      ];
    }

    const salt = crypto.randomBytes(16);
    const passwordHash = await scrypt(password, salt, 64);
    let userId;
    let sessionToken;

    // Account creation and first-session creation either both succeed or both roll back.
    db.exec("BEGIN IMMEDIATE;");
    try {
      userId = Number(
        db
          .prepare(
            `
        INSERT INTO users(name, email, salt, hash) VALUES (?, ?, ?, ?)
      `,
          )
          .run(name, email, salt, passwordHash).lastInsertRowid,
      );
      sessionToken = createSession(userId);
      db.exec("COMMIT;");
    } catch (error) {
      try {
        db.exec("ROLLBACK;");
      } catch {}
      if (/UNIQUE constraint failed: users\.email/i.test(error.message)) {
        return [409, "An account with this email already exists"];
      }
      throw error;
    }

    setSessionCookie(res, sessionToken);
    return [201, null, userId];
  }

  async function login(req, res, body) {
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password =
      typeof body?.password === "string" ? body.password.slice(0, 128) : "";
    const address = String(req.socket?.remoteAddress || "unknown");
    // Hash the address/email pair so raw IP addresses and email addresses are not
    // stored in the rate-limit table.
    const key = rateLimitKey(`${address}\0${email}`);
    const timestamp = now();
    const attempts = recordLoginAttempt(key, timestamp);
    if (attempts > MAX_ATTEMPTS) {
      return [429, "Too many attempts. Try again in 15 minutes"];
    }

    const user = db
      .prepare("SELECT id, salt, hash FROM users WHERE email = ?")
      .get(email);
    const candidate = await scrypt(
      password,
      user ? user.salt : Buffer.alloc(16),
      64,
    );
    if (!user || !crypto.timingSafeEqual(candidate, user.hash)) {
      return [401, "Invalid email or password"];
    }

    db.prepare("DELETE FROM login_attempts WHERE key = ?").run(key);
    const sessionToken = createSession(user.id);
    setSessionCookie(res, sessionToken);
    return [200, null, Number(user.id)];
  }

  function logout(req, res) {
    const token = tokenOf(req);
    if (token) {
      db.prepare("DELETE FROM sessions WHERE token = ?").run(hashToken(token));
    }
    res.setHeader("Set-Cookie", cookie("", 0));
  }

  return { currentUser, register, login, logout };
}

module.exports = { createAuth };
