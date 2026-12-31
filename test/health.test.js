const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const Finance = require('../finance');
const {startServer} = require('../server');

const tracker = () => {
  const s = Finance.empty();
  s.tx = [{d:'2026-01-01', n:'Salary', a:1000, c:'Income'}, {d:'2026-01-02', n:'Shop', a:-900, c:'Shopping'}];
  s.loans = [{n:'Car', p:5000, r:10, e:500}];
  return s;
};

test('weak finances score low and each factor explains itself', () => {
  const {score, parts} = Finance.summarize(tracker(), '2026-02-01').health;
  assert.equal(parts.reduce((a, p) => a + p[2], 0), 100);
  assert.equal(score, 28); // 12.5 savings rate + 15 consistency
  assert.match(parts[2][3], /50% of income goes to EMIs/);
  assert.match(parts[4][4], /₹600/);
});

test('health adds rounded factors and ignores transfer-only months', () => {
  const s = tracker();
  s.bal = 100;
  s.tx[1].a = -901;
  s.tx.push({d:'2026-02-05', n:'Lend to Sam', a:-200, c:'Other'});
  const report = Finance.summarize(s, '2026-03-01');
  assert.equal(report.health.score, 27);
  assert.equal(report.health.score, report.health.parts.reduce((sum,p) => sum + Math.round(p[1]), 0));
  assert.deepEqual(report.window, ['2026-01']);
});

test('no income gives a plain message instead of a huge percentage', () => {
  const s = tracker();
  s.tx.shift();
  assert.equal(Finance.summarize(s, '2026-02-01').health.parts[2][3], 'No income recorded yet');
});

test('the server returns the score and saved history', async t => {
  const server = startServer(':memory:');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const root = `http://127.0.0.1:${server.address().port}`;
  const state = {...tracker(), scores:[{m:'2026-01', score:28, points:[13, 15, 0, 0, 0]}]};
  const signUp = await fetch(root + '/api/register', {method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({name:'Test User', email:'a@example.com', password:'Passw0rdOk'})});
  const cookie = signUp.headers.get('set-cookie').split(';')[0];
  const {user} = await (await fetch(root + '/api/dashboard', {headers:{cookie}})).json();
  const put = await fetch(root + '/api/dashboard', {method:'PUT', headers:{'content-type':'application/json', cookie, 'x-finwise-user':String(user.id)},
    body: JSON.stringify({revision:0, state})});
  assert.equal(put.status, 200);
  const body = await (await fetch(root + '/api/health?today=2026-02-01', {headers:{cookie}})).json();
  assert.equal(body.score, 28);
  assert.equal(body.factors.length, 5);
  assert.equal(body.history.length, 1);
  assert.equal((await fetch(root + '/health-page.js')).status, 200);
});
