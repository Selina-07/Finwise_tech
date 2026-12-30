const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const Finance = require('../finance');
const Debt = require('../debt');
const {startServer} = require('../server');

const loan = {n:'Car loan', p:10000, r:12, e:1000, day:5};
const tracker = () => { const s = Finance.empty(); s.bal = 5000; Debt.add(s, loan); return s; };

test('adding a loan creates its autopay entry and rejects bad input', () => {
  const s = tracker();
  assert.equal(s.rec[0].n, 'Car loan EMI');
  assert.throws(() => Debt.add(s, loan), /already exists/);
  assert.throws(() => Debt.add(s, {...loan, n:'B', e:50}), /never be repaid/);
  assert.throws(() => Debt.add(s, {...loan, n:'C', day:40}), /Due day/);
});

test('paying an EMI splits interest and principal, once a month', () => {
  const s = tracker();
  Debt.pay(s, 0, '2026-01-05');
  assert.equal(s.loans[0].p, 9100);
  assert.equal(s.loans[0].history[0].interest, 100);
  assert.equal(s.bal, 4000);
  assert.equal(s.tx.length, 1);
  assert.ok(Debt.isPaid(s, s.rec[0], '2026-01'));
  assert.throws(() => Debt.pay(s, 0, '2026-01-20'), /already/);
  assert.ok(Finance.validState(s));
});

test('an EMI already in an imported statement is not deducted twice', () => {
  const s = tracker();
  s.tx.push({d:'2026-01-05', n:'Car loan EMI', a:-1000, c:'EMI'});
  Debt.pay(s, 0, '2026-01-06');
  assert.equal(s.bal, 5000);
  assert.equal(s.tx.length, 1);
});

test('the last payment closes the loan and stops its autopay', () => {
  const s = tracker();
  s.loans[0].p = 500;
  Debt.pay(s, 0, '2026-01-05');
  assert.equal(s.loans[0].closed, true);
  assert.equal(s.rec.length, 0);
  assert.equal(Finance.summarize(s, '2026-02-01').emi, 0);
});

test('extra payments never cost more interest than EMIs alone', () => {
  const [base, avalanche, snowball] = Debt.strategies([loan, {n:'Phone', p:2000, r:18, e:200}], 500);
  assert.ok(avalanche.interest < base.interest);
  assert.ok(avalanche.interest <= snowball.interest);
});

test('the server reports debts from what is saved in SQLite', async t => {
  const server = startServer(':memory:');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const root = `http://127.0.0.1:${server.address().port}`;
  const signUp = await fetch(root + '/api/register', {method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({name:'Test User', email:'a@example.com', password:'Passw0rdOk'})});
  const cookie = signUp.headers.get('set-cookie').split(';')[0];
  const {user} = await (await fetch(root + '/api/dashboard', {headers:{cookie}})).json();
  const put = await fetch(root + '/api/dashboard', {method:'PUT', headers:{'content-type':'application/json', cookie, 'x-finwise-user':String(user.id)},
    body: JSON.stringify({revision:0, state:tracker()})});
  assert.equal(put.status, 200);
  const body = await (await fetch(root + '/api/debts', {headers:{cookie}})).json();
  assert.equal(body.outstanding, 10000);
  assert.equal(body.interestThisMonth, 100);
  for (const file of ['debt.js', 'debts-page.js']) assert.equal((await fetch(`${root}/${file}`, {headers:{cookie}})).status, 200);
});
