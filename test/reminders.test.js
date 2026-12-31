'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {DatabaseSync} = require('node:sqlite');
const {startServer} = require('../server');
const {createReminders, resendMailer} = require('../reminders');
const Finance = require('../finance');

const user = {id: 1, email: 'alice@example.com'};
const request = {action: 'request', timeZone: 'Asia/Kolkata'};
const codeOf = mail => mail.text.match(/\b\d{6}\b/)[0];
const subscription = {n: 'Music', a: 150.5, day: 31, every: 1, mon: 1, used: false, type: 'Subscription'};

function fixture(t, records = [subscription]) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE users(id INTEGER, email TEXT); CREATE TABLE trackers(user_id INTEGER, state TEXT)');
  db.prepare('INSERT INTO users VALUES (?, ?)').run(user.id, user.email);
  db.prepare('INSERT INTO trackers VALUES (?, ?)').run(user.id, JSON.stringify({rec: records}));
  t.after(() => db.close());
  const f = {db, time: Date.parse('2028-02-28T03:29:00Z'), mail: []};
  f.create = () => createReminders(db, {now: () => f.time, mailer: async mail => {
    f.mail.push(mail);
    if (f.fail) throw new Error('Provider failure');
  }});
  f.service = f.create();
  f.enable = async () => {
    assert.deepEqual(await f.service.change(user, request), [200]);
    const code = codeOf(f.mail.pop());
    assert.deepEqual(await f.service.change(user, {action: 'verify', code}), [200]);
  };
  return f;
}

test('only the signed-in account can verify and manage its own address', async t => {
  const mail = [];
  const server = startServer(':memory:', {mailer: async message => mail.push(message)});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const api = (headers, data, path = '/api/reminders') => fetch(base + path, {
    method: data ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', ...headers},
    body: JSON.stringify(data)
  });
  assert.equal((await api({})).status, 401);
  const registered = await api({}, {name: 'Alice', email: user.email, password: 'Testpass123'}, '/api/register');
  const cookie = registered.headers.get('set-cookie').split(';')[0];
  const headers = {cookie, 'X-FinWise-User': '1'};
  assert.equal((await api({cookie})).status, 409);
  assert.equal((await api({cookie, 'X-FinWise-User': '2'}, request)).status, 409);
  assert.deepEqual(await (await api(headers)).json(),
    {enabled: false, configured: true, email: user.email, timeZone: null, pending: false, failed: false});
  assert.equal((await api(headers, {...request, timeZone: 'Invalid/Zone'})).status, 400);
  const pending = await (await api(headers, {...request, email: 'other@example.com'})).json();
  assert.equal(pending.pending, true);
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, user.email);
  assert.equal((await api(headers, request)).status, 429);
  const verify = {action: 'verify', code: codeOf(mail[0])};
  const enabled = await (await api(headers, verify)).json();
  assert.deepEqual(enabled, {...pending, enabled: true, pending: false});
  assert.equal((await api(headers, {action: 'disable'})).status, 200);
  assert.equal((await api(headers, verify)).status, 400);
  assert.equal((await api(headers, request)).status, 429);
});

test('codes expire in ten minutes, allow five attempts and enforce hourly request limit', async t => {
  const f = fixture(t);
  const {change, settings} = f.service;
  await change(user, request);
  f.time += 600_000;
  assert.equal(settings(user).pending, false);
  assert.equal((await change(user, {action: 'verify', code: codeOf(f.mail[0])}))[0], 400);
  await change(user, request);
  for (let i = 0; i < 5; i++) assert.equal((await change(user, {action: 'verify', code: '000000'}))[0], 400);
  assert.equal((await change(user, {action: 'verify', code: codeOf(f.mail[1])}))[0], 429);
  for (let i = 0; i < 3; i++) {
    f.time += 60_000;
    await change(user, request);
  }
  f.time += 60_000;
  assert.equal((await change(user, request))[0], 429);
  assert.equal(f.mail.length, 5);
  f.time += 3600_000;
  await f.enable();
});

test('unconfigured or failed mail cannot enable reminders', async t => {
  const f = fixture(t);
  const offline = createReminders(f.db);
  assert.equal(offline.settings(user).configured, false);
  assert.equal((await offline.change(user, request))[0], 503);
  f.fail = true;
  assert.equal((await f.service.change(user, request))[0], 502);
  assert.equal(f.service.settings(user).pending, false);
  assert.equal((await f.service.change(user, {action: 'verify', code: codeOf(f.mail[0])}))[0], 400);
});

test('9 AM local digest clamps monthly and yearly renewals and survives restart', async t => {
  const f = fixture(t, [
    subscription, {...subscription, n: 'Annual', every: 12, mon: 2},
    {...subscription, n: 'January', every: 12}, {...subscription, n: 'Cancelled', cancel: true},
    {...subscription, n: 'Bill', type: 'Bill'}, {...subscription, n: 'EMI', type: 'EMI'}
  ]);
  await f.enable();
  await f.service.run();
  assert.equal(f.mail.length, 0);
  f.time += 60_000;
  await f.service.run();
  assert.equal(f.mail.length, 1);
  assert.match(f.mail[0].text, /2028-02-29/);
  assert.match(f.mail[0].text, /Music.*₹150\.5/);
  assert.match(f.mail[0].text, /Annual/);
  assert.doesNotMatch(f.mail[0].text, /January|Cancelled|Bill|EMI/);
  f.time += 3600_000;
  await f.create().run();
  assert.equal(f.mail.length, 1);
  f.time = Date.parse('2029-02-27T16:00:00Z');
  await f.create().run();
  assert.match(f.mail[1].text, /2029-02-28/);
  await f.service.change(user, {action: 'disable'});
  f.time = Date.parse('2029-03-30T16:00:00Z');
  await f.service.run();
  assert.equal(f.mail.length, 2);
});

test('30-day cycles count from purchase through short months and leap years', () => {
  const plan = {type:'Subscription', intervalDays:30, startDate:'2028-01-30', a:100};
  assert.equal(Finance.nextPaymentDate(plan, '2027-01-01'), '2028-02-29');
  assert.equal(Finance.nextPaymentDate(plan, '2028-01-30'), '2028-02-29');
  assert.equal(Finance.nextPaymentDate(plan, '2028-02-29'), '2028-02-29');
  assert.equal(Finance.nextPaymentDate(plan, '2028-03-01'), '2028-03-30');
  assert.equal(Finance.nextPaymentDate(plan, '2028-03-31'), '2028-04-29');
  assert.equal(Finance.annualCost(plan, '2028-01-30'), 1200);
  assert.equal(Finance.annualCost(plan, '2028-02-28'), 1300);
  assert.equal(Finance.validSchedule({...plan, startDate:'2027-02-29'}), false);
  assert.equal(Finance.validSchedule({...plan, type:'Bill'}), false);
  assert.equal(Finance.validSchedule({...plan, intervalDays:0}), false);
});

test('verified reminders include only this account’s open amounts due tomorrow, once', async t => {
  const f = fixture(t);
  const loan = (person, a, due = '2028-02-29') => ({n:person,d:'2028-01-01',a,c:'Other',
    transfer:{kind:a < 0 ? 'Lent' : 'Borrowed',person,due}});
  const tx = [loan('Alice',-500),loan('Ben',700),loan('Chris',900),loan('Dana',150,'2028-03-01'),
    {n:'Alice',d:'2028-02-01',a:230,note:'repay private note'},
    {n:'Chris',d:'2028-02-05',a:-900,remarks:'repay'}];
  f.db.prepare('UPDATE trackers SET state = ? WHERE user_id = 1').run(JSON.stringify({rec:[subscription],tx}));
  f.db.prepare('INSERT INTO users VALUES(2,?)').run('another@example.com');
  f.db.prepare('INSERT INTO trackers VALUES(2,?)').run(JSON.stringify({rec:[],tx:[loan('Other',888)]}));
  f.time += 60_000;
  await f.service.run();
  assert.equal(f.mail.length,0);
  await f.enable();
  await f.service.run();
  await f.create().run();
  assert.equal(f.mail.length,1);
  assert.equal(f.mail[0].to,user.email);
  assert.match(f.mail[0].text,/Music/);
  assert.match(f.mail[0].text,/To receive.*₹270/);
  assert.match(f.mail[0].text,/To pay.*₹700/);
  assert.doesNotMatch(f.mail[0].text,/Alice|Ben|private|₹900|₹888|₹150\s/);
});

test('a settled personal loan needs no email even when no subscriptions are tracked', async t => {
  const f = fixture(t, []);
  await f.enable();
  const tx = [{n:'Mira',d:'2028-02-15',c:'Other',a:-100,
    transfer:{person:'Mira',kind:'Lent',due:'2028-02-29'}},
    {n:'Mira',d:'2028-02-27',c:'Other',a:100,note:'Repay'}];
  const save = () => f.db.prepare('UPDATE trackers SET state = ?').run(JSON.stringify({rec:[],tx}));
  save();
  f.time += 60_000;
  await f.service.run();
  assert.equal(f.mail.length,0);
  tx.pop();
  save();
  await f.service.run();
  assert.equal(f.mail.length,1);
  assert.match(f.mail[0].text,/To receive.*₹100/);
});

test('30-day emails start the day before the first renewal and repeat once per cycle', async t => {
  const plan = {n:'Video', type:'Subscription', used:true, a:499, startDate:'2026-12-01', intervalDays:30};
  const f = fixture(t, [plan, {...plan, n:'Stopped', cancel:true}]);
  f.time = Date.parse('2026-11-30T03:30:00Z');
  await f.enable();
  await f.service.run();
  assert.equal(f.mail.length, 0);
  for (const [i, [remind, due]] of [
    ['2026-12-30','2026-12-31'], ['2027-01-29','2027-01-30'], ['2027-02-28','2027-03-01']
  ].entries()) {
    f.time = Date.parse(remind + 'T03:29:00Z');
    await f.service.run();
    assert.equal(f.mail.length, i);
    f.time += 60_000;
    await f.service.run();
    await f.create().run();
    assert.equal(f.mail.length, i + 1);
    assert.ok(f.mail[i].text.includes(due));
    assert.match(f.mail[i].text, /Video.*₹499/);
    assert.doesNotMatch(f.mail[i].text, /Stopped/);
    f.time += 86400000;
    await f.service.run();
    assert.equal(f.mail.length, i + 1);
  }
});

test('failed delivery retries with the same provider key and never sends a day late', async t => {
  const f = fixture(t, [{...subscription, day: 1, every: 12}]);
  await f.enable();
  f.time = Date.parse('2027-12-31T13:30:00Z');
  f.fail = true;
  await f.service.run();
  assert.match(f.mail[0].text, /2028-01-01/);
  assert.equal(f.service.settings(user).failed, true);
  f.fail = false;
  await f.create().run();
  assert.equal(f.mail.length, 1);
  f.time += 300_000;
  await f.create().run();
  assert.equal(f.mail[0].key, f.mail[1].key);
  assert.equal(f.service.settings(user).failed, false);
  f.time = Date.parse('2028-12-31T18:29:00Z');
  f.fail = true;
  await f.service.run();
  f.time += 12 * 3600_000;
  await f.create().run();
  assert.equal(f.mail.length, 3);
});

test('shutdown aborts in-flight delivery and preserves the retry key', async t => {
  const f = fixture(t);
  await f.enable();
  f.time += 60_000;
  let pending;
  const service = createReminders(f.db, {now: () => f.time, mailer: mail => {
    pending = mail;
    return new Promise((resolve, reject) => mail.signal.addEventListener('abort', reject, {once: true}));
  }});
  const running = service.run();
  service.stop();
  await running;
  assert.equal(pending.signal.aborted, true);
  f.time += 300_000;
  await f.create().run();
  assert.equal(f.mail[0].key, pending.key);
});

test('Resend adapter uses plain text, a single recipient and an idempotency key', async () => {
  assert.equal(resendMailer('', 'from@example.com'), null);
  const send = resendMailer('test-key', 'from@example.com', async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(init.headers['Idempotency-Key'], 'test-id');
    assert.equal(init.headers.Authorization, 'Bearer test-key');
    assert.deepEqual(JSON.parse(init.body), {from: 'from@example.com', to: [user.email], subject: 'Topic', text: 'Body'});
    return Response.json({id: 'accepted'});
  });
  await send({to: user.email, key: 'test-id', subject: 'Topic', text: 'Body'});
});
