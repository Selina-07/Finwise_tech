const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {mkdtempSync, unlinkSync, rmdirSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const Finance = require('../finance');
const {startServer} = require('../server');

function fixture() {
  return {
    bal: 4800.50,
    tx: [
      {d:'2026-01-01', n:'Salary', a:5200, c:'Income'},
      {d:'2026-01-02', n:'House rent', a:-500, c:'Bills'},
      {d:'2026-02-01', n:'Salary', a:5300, c:'Income'},
      {d:'2026-02-02', n:'House rent', a:-510, c:'Bills'},
      {d:'2026-02-03', n:'Lunch', a:-25.50, c:'Food', b:'4,800.50'}
    ],
    goals: [{n:'Emergency fund', t:1500, s:200, m:6}],
    loans: [{n:'Bike', p:3000, r:8, e:150}],
    rec: [{n:'Bike', a:150, old:140, every:1, mon:1, day:12, used:true, type:'EMI', cancel:false}],
    scen: [{n:'Example', emi:22, once:77}],
    extra:'400'
  };
}

test('uses complete months for averages and keeps every metric', () => {
  const report = Finance.summarize(fixture(), '2026-02-10');
  assert.equal(report.months['2026-02'].inc, 5300);
  assert.equal(report.months['2026-02'].exp, 535.50);
  assert.equal(report.months['2026-02'].cats.Food, 25.50);
  assert.equal(report.averages.left, 4700);
  assert.equal(report.debt, 3000);
  assert.equal(report.emi, 150);
  assert.equal(report.saved, 200);
  assert.equal(report.target, 1500);
  assert.equal(report.health.score, 100);
});

test('empty tracker and first month have usable metrics', () => {
  const state = Finance.empty();
  const report = Finance.summarize(state, '2026-02-01');
  assert.equal(report.health.score, 0);
  assert.equal(report.averages.left, 0);
  state.tx.push({d:'2026-02-01', n:'Tea', c:'Food', a:-10});
  assert.equal(Finance.summarize(state, '2026-02-10').averages.left, -10);
});

async function listen(db) {
  const server = startServer(db);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const root = `http://127.0.0.1:${server.address().port}`;
  const api = root + '/api/dashboard?today=2026-02-10';
  const post = (path, body, cookie = '') => fetch(root + path, {
    method: 'POST',
    headers: {'content-type':'application/json', cookie},
    body: JSON.stringify(body)
  });
  async function signUp(email) {
    const res = await post('/api/register', {name:'Test User', email, password:'Passw0rdOk'});
    const cookie = (res.status === 201 ? res : await post('/api/login', {email, password:'Passw0rdOk'}))
      .headers.get('set-cookie').split(';')[0];
    const read = async () => (await fetch(api, {headers:{cookie}})).json();
    const {user} = await read();
    return {
      cookie,
      read: async () => { const {user, ...rest} = await read(); return rest; },
      write: (state, revision, headers) => fetch(api, {
        method: 'PUT',
        headers: {'content-type':'application/json', cookie, 'x-finwise-user':String(user.id), ...headers},
        body: JSON.stringify({state, revision})
      })
    };
  }
  return {root, post, signUp, close: () => new Promise(resolve => server.close(resolve))};
}

test('API persists all original fields across restart and rejects stale writes', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'finwise-test-'));
  const file = join(dir, 'tracker.sqlite');
  let server = await listen(file);
  let api = await server.signUp('a@example.com');
  t.after(async () => {
    await server.close();
    unlinkSync(file);
    rmdirSync(dir);
  });
  assert.deepEqual(await api.read(), {state:null, revision:0, summary:null});
  const saved = fixture();
  const put = await api.write(saved, 0);
  assert.equal(put.status, 200);
  assert.equal((await put.json()).revision, 1);
  assert.equal((await api.write(Finance.empty(), 0)).status, 409);
  await server.close();
  server = await listen(file);
  api = await server.signUp('a@example.com');
  const result = await api.read();
  assert.deepEqual(result.state, saved);
  assert.equal(result.summary.averages.left, 4700);
  assert.equal((await api.write(Finance.empty(), 1)).status, 200);
  assert.deepEqual((await api.read()).state, Finance.empty());
});

test('serves the dashboard assets and rejects malformed data and cross-origin writes', async t => {
  const server = await listen(':memory:');
  t.after(server.close);
  const api = await server.signUp('a@example.com');
  assert.match(await (await fetch(server.root, {headers:{cookie:api.cookie}})).text(), /name="finwise-api"/);
  for (const file of ['finwise.html','dashboard.css','finance.js','storage.js','dashboard.js','autopay-page.js','cashflow-page.js','reminder-settings.js','lending.js','lending-page.js','assets/inter.woff2']) {
    assert.equal((await fetch(server.root + '/' + file, {headers:{cookie:api.cookie}})).status, 200);
  }
  for (const file of ['server.js','reminders.js','.env','data/finwise.sqlite','.git/config']) {
    assert.equal((await fetch(server.root + '/' + file, {headers:{cookie:api.cookie}})).status, 404);
  }
  assert.equal((await api.write({}, 0)).status, 400);
  const invalid = fixture();
  invalid.tx[0].d = '2026-02-31';
  assert.equal((await api.write(invalid, 0)).status, 400);
  assert.equal((await api.write(fixture(), 0, {origin:'https://example.com'})).status, 403);
  assert.equal((await api.read()).revision, 0);
});

test('saved personal transfers and manual corrections are isolated per signed-in account', async t => {
  const server = await listen(':memory:');
  t.after(server.close);
  const alice = await server.signUp('alice@example.com');
  const bob = await server.signUp('bob@example.com');
  const state = {...Finance.empty(), bal:700, tx:[
    {d:'2026-01-04',a:-500,c:'Other',n:'Ravi',note:'Lend'},
    {d:'2026-02-01',a:200,c:'Other',n:'Transfer',transfer:{kind:'Recovered',person:'Ravi'}}
  ]};
  assert.equal((await alice.write(state,0)).status,200);
  assert.equal((await bob.write(Finance.empty(),0)).status,200);
  const saved = await alice.read();
  assert.deepEqual(saved.state,state);
  assert.equal(saved.summary.lending.receive,300);
  assert.equal(saved.summary.averages.inc,0);
  assert.deepEqual((await bob.read()).summary.lending.entries,[]);
  state.tx[1].transfer.kind = 'Repaid';
  assert.equal((await alice.write(state,1)).status,400);
  assert.equal((await alice.read()).summary.lending.receive,300);
});

test('requires sign-in, keeps accounts separate and limits password guesses', async t => {
  const server = await listen(':memory:');
  t.after(server.close);
  const page = await fetch(server.root, {redirect:'manual'});
  assert.equal(page.headers.get('location'), '/login');
  assert.equal((await fetch(server.root + '/api/dashboard')).status, 401);
  const a = await server.signUp('a@example.com');
  const b = await server.signUp('b@example.com');
  assert.equal((await a.write(fixture(), 0)).status, 200);
  assert.equal((await b.read()).state, null);
  assert.equal((await a.write(fixture(), 0, {cookie:b.cookie})).status, 409);
  assert.equal((await server.post('/api/register', {name:'X Y', email:'A@example.com', password:'Passw0rdOk'})).status, 409);
  assert.equal((await server.post('/api/register', {name:'X Y', email:'c@example.com', password:'weak'})).status, 400);
  await server.post('/api/logout', {}, a.cookie);
  assert.equal((await fetch(server.root + '/api/dashboard', {headers:{cookie:a.cookie}})).status, 401);
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await server.post('/api/login', {email:'b@example.com', password:'nope'})).status);
  assert.deepEqual(codes, [401,401,401,401,401,429]);
});
