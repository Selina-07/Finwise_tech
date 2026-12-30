'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {openDatabase} = require('../db');
const {createAuth} = require('../auth');

function response() {
  return {headers: {}, setHeader(name, value) { this.headers[name] = value; }};
}

function request(cookie = '', remoteAddress = '127.0.0.1') {
  return {headers: {cookie}, socket: {remoteAddress}};
}

test('registration stores a password hash and creates a secure session cookie', async t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const auth = createAuth(db, {secure: true});
  const res = response();

  const result = await auth.register(res, {
    name: 'Test User', email: 'Test@example.com', password: 'StrongPass123'
  });
  assert.deepEqual(result, [201, null, 1]);
  assert.match(res.headers['Set-Cookie'], /HttpOnly/);
  assert.match(res.headers['Set-Cookie'], /SameSite=Strict/);
  assert.match(res.headers['Set-Cookie'], /Secure/);

  const user = db.prepare('SELECT email, salt, hash FROM users WHERE id = 1').get();
  assert.equal(user.email, 'test@example.com');
  assert.notEqual(user.hash.toString(), 'StrongPass123');
  assert.equal(user.hash.length, 64);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 1);

  const cookie = res.headers['Set-Cookie'].split(';')[0];
  assert.equal(auth.currentUser(request(cookie)).email, 'test@example.com');
});

test('login attempt limits survive auth service recreation', async t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const auth = createAuth(db);
  const registerResponse = response();
  await auth.register(registerResponse, {
    name: 'Test User', email: 'user@example.com', password: 'StrongPass123'
  });

  const req = request('', '192.0.2.10');
  for (let i = 0; i < 5; i++) {
    assert.equal((await auth.login(req, response(), {
      email: 'user@example.com', password: 'incorrect'
    }))[0], 401);
  }

  const restartedAuth = createAuth(db);
  assert.equal((await restartedAuth.login(req, response(), {
    email: 'user@example.com', password: 'incorrect'
  }))[0], 429);
});

test('login rate limit resets after its fifteen-minute window', async t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  let timestamp = 1_800_000_000_000;
  const auth = createAuth(db, {now: () => timestamp});
  const registerResponse = response();
  await auth.register(registerResponse, {
    name: 'Test User', email: 'user@example.com', password: 'StrongPass123'
  });
  const req = request('', '192.0.2.11');
  for (let i = 0; i < 5; i++) {
    assert.equal((await auth.login(req, response(), {
      email: 'user@example.com', password: 'incorrect'
    }))[0], 401);
  }
  assert.equal((await auth.login(req, response(), {
    email: 'user@example.com', password: 'incorrect'
  }))[0], 429);

  timestamp += 15 * 60 * 1000 + 1;
  assert.equal((await auth.login(req, response(), {
    email: 'user@example.com', password: 'incorrect'
  }))[0], 401);
});

test('logout revokes the server-side session', async t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const auth = createAuth(db);
  const res = response();
  await auth.register(res, {
    name: 'Test User', email: 'user@example.com', password: 'StrongPass123'
  });
  const cookie = res.headers['Set-Cookie'].split(';')[0];
  assert.ok(auth.currentUser(request(cookie)));
  auth.logout(request(cookie), res);
  assert.equal(auth.currentUser(request(cookie)), null);
  assert.match(res.headers['Set-Cookie'], /Max-Age=0/);
});

test('database migration preserves existing user and tracker records', t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.prepare('INSERT INTO users(name, email, salt, hash) VALUES (?, ?, ?, ?)')
    .run('Existing User', 'existing@example.com', Buffer.alloc(16), Buffer.alloc(64));
  db.prepare('INSERT INTO trackers(user_id, revision, state) VALUES (?, ?, ?)')
    .run(1, 7, JSON.stringify({tx: [], rec: [], loans: [], goals: [], bal: 0, scen: []}));

  // Re-running initialization is idempotent and leaves user data untouched.
  const {initializeDatabase} = require('../db');
  initializeDatabase(db);
  assert.equal(db.prepare('SELECT name FROM users WHERE id = 1').get().name, 'Existing User');
  assert.equal(db.prepare('SELECT revision FROM trackers WHERE user_id = 1').get().revision, 7);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
});
