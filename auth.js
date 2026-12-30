// Accounts and sessions, using only built-in Node modules.
'use strict';
const crypto = require('node:crypto');
const {promisify} = require('node:util');
const scrypt = promisify(crypto.scrypt);

const WEEK = 7 * 24 * 3600 * 1000;
const WINDOW = 15 * 60 * 1000;
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');

function createAuth(db, {secure = false} = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    salt BLOB NOT NULL, hash BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL
  );`);
  const failures = new Map();

  const tokenOf = req => /(?:^|;\s*)finwise_session=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
  const cookie = (value, seconds) => `finwise_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}`
    + (secure ? '; Secure' : '');

  function currentUser(req) {
    const token = tokenOf(req);
    if (!token) return null;
    return db.prepare(`SELECT users.id, name, email FROM sessions JOIN users ON users.id = user_id
      WHERE token = ? AND expires > ?`).get(hashToken(token), Date.now()) || null;
  }

  function startSession(res, userId) {
    const token = crypto.randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hashToken(token), userId, Date.now() + WEEK);
    res.setHeader('Set-Cookie', cookie(token, WEEK / 1000));
  }

  async function register(res, body) {
    const name = String(body?.name ?? '').trim();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    if (name.length < 2 || name.length > 80) return [400, 'Enter your full name'];
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return [400, 'Enter a valid email'];
    if (password.length < 8 || password.length > 128 || !/[A-Z]/.test(password) ||
        !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return [400, 'Password needs 8+ characters with an uppercase letter, a lowercase letter and a number'];
    }
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, 64);
    let id;
    try {
      id = db.prepare('INSERT INTO users (name, email, salt, hash) VALUES (?, ?, ?, ?)')
        .run(name, email, salt, hash).lastInsertRowid;
    } catch (e) {
      if (/UNIQUE/.test(e.message)) return [409, 'An account with this email already exists'];
      throw e;
    }
    startSession(res, id);
    return [201, null, Number(id)];
  }

  async function login(req, res, body) {
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '').slice(0, 128);
    const key = req.socket.remoteAddress + ' ' + email;
    let entry = failures.get(key);
    if (!entry || entry.until < Date.now()) entry = {count: 0, until: Date.now() + WINDOW};
    if (entry.count >= 5) return [429, 'Too many attempts. Try again in 15 minutes'];
    // Count before hashing, so parallel guesses cannot slip past the limit.
    entry.count++;
    failures.set(key, entry);
    const user = db.prepare('SELECT id, salt, hash FROM users WHERE email = ?').get(email);
    const hash = await scrypt(password, user ? user.salt : Buffer.alloc(16), 64);
    if (!user || !crypto.timingSafeEqual(hash, user.hash)) return [401, 'Invalid email or password'];
    failures.delete(key);
    startSession(res, user.id);
    return [200, null, user.id];
  }

  function logout(req, res) {
    const token = tokenOf(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(token));
    res.setHeader('Set-Cookie', cookie('', 0));
  }

  return {currentUser, register, login, logout};
}

module.exports = {createAuth};
