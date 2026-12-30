const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const Finance = require('../finance');
const Goals = require('../goals');
const {startServer} = require('../server');

const tracker = () => {
  const s = Finance.empty();
  Goals.add(s, {n:'Laptop', t:50000, s:20000, m:6}, '2026-01-10');
  return s;
};

test('works out the monthly amount and counts down the months', () => {
  const s = tracker();
  assert.equal(Goals.analyze(s, 8000, '2026-01-10').goals[0].monthly, 5000);
  assert.equal(Goals.analyze(s, 8000, '2026-03-01').goals[0].monthsLeft, 4);
  assert.equal(Goals.analyze(s, 8000, '2027-01-01').goals[0].verdict, 'Deadline passed');
});

test('saving money updates the goal and its history', () => {
  const s = tracker();
  Goals.deposit(s, 0, 5000, '2026-01-20');
  assert.equal(s.goals[0].s, 25000);
  assert.equal(s.goals[0].history.length, 1);
  assert.throws(() => Goals.deposit(s, 0, -30000, '2026-01-21'), /more than you have saved/);
  assert.ok(Finance.validState(s));
});

test('unrealistic and competing goals get a longer timeline', () => {
  const s = tracker();
  const slow = Goals.analyze(s, 3000, '2026-01-10').goals[0];
  assert.equal(slow.verdict, 'Not realistic');
  assert.equal(slow.suggestedMonths, 13);
  Goals.add(s, {n:'Trip', t:30000, m:8}, '2026-01-10');
  assert.equal(Goals.analyze(s, 6000, '2026-01-10').goals[1].verdict, 'Clashes with other goals');
  assert.equal(Goals.analyze(s, -10, '2026-01-10').goals[0].verdict, 'No surplus yet');
});

test('the server reports goals saved in SQLite', async t => {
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
  const body = await (await fetch(root + '/api/goals?today=2026-01-10', {headers:{cookie}})).json();
  assert.equal(body.goals[0].monthly, 5000);
  for (const file of ['goals.js', 'goals-page.js']) assert.equal((await fetch(`${root}/${file}`, {headers:{cookie}})).status, 200);
});
