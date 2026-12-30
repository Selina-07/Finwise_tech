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
  return {
    root,
    read: async () => (await fetch(api)).json(),
    write: (state, revision, headers) => fetch(api, {
      method: 'PUT',
      headers: {'content-type':'application/json', ...headers},
      body: JSON.stringify({state, revision})
    }),
    close: () => new Promise(resolve => server.close(resolve))
  };
}

test('API persists all original fields across restart and rejects stale writes', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'finwise-test-'));
  const file = join(dir, 'tracker.sqlite');
  let api = await listen(file);
  t.after(async () => {
    await api.close();
    unlinkSync(file);
    rmdirSync(dir);
  });
  assert.deepEqual(await api.read(), {state:null, revision:0, summary:null});
  const saved = fixture();
  const put = await api.write(saved, 0);
  assert.equal(put.status, 200);
  assert.equal((await put.json()).revision, 1);
  assert.equal((await api.write(Finance.empty(), 0)).status, 409);
  await api.close();
  api = await listen(file);
  const result = await api.read();
  assert.deepEqual(result.state, saved);
  assert.equal(result.summary.averages.left, 4700);
  assert.equal((await api.write(Finance.empty(), 1)).status, 200);
  assert.deepEqual((await api.read()).state, Finance.empty());
});

test('serves the dashboard assets and rejects malformed data and cross-origin writes', async t => {
  const api = await listen(':memory:');
  t.after(api.close);
  assert.match(await (await fetch(api.root)).text(), /name="finwise-api"/);
  for (const file of ['finwise.html','dashboard.css','finance.js','storage.js','dashboard.js','assets/inter.woff2']) {
    assert.equal((await fetch(api.root + '/' + file)).status, 200);
  }
  for (const file of ['server.js','data/finwise.sqlite','.git/config']) {
    assert.equal((await fetch(api.root + '/' + file)).status, 404);
  }
  assert.equal((await api.write({}, 0)).status, 400);
  const invalid = fixture();
  invalid.tx[0].d = '2026-02-31';
  assert.equal((await api.write(invalid, 0)).status, 400);
  assert.equal((await api.write(fixture(), 0, {origin:'https://example.com'})).status, 403);
  assert.equal((await api.read()).revision, 0);
});
