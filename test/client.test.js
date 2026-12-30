const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const Finance = require('../finance');

const source = name => readFileSync(join(__dirname, '..', name), 'utf8');

// Run the app's scripts in document order with an isolated store for each test.
async function app({storage = new Map(), api} = {}) {
  class Chart { destroy() {} }
  const elements = {};
  const element = id => elements[id] ??= {
    innerHTML:'', value:'', close() {}, showModal() {},
    insertAdjacentHTML(position, text) { this.innerHTML += text; }
  };
  const context = vm.createContext({
    document: {
      getElementById: element,
      querySelector: () => api && {content:'/api/dashboard'},
      addEventListener() {}, body: {classList: {toggle() {}}}
    },
    localStorage: {getItem:key => storage.get(key), setItem:(key, value) => storage.set(key, value)},
    Chart, window: {Chart, addEventListener() {}, scrollTo() {}},
    setInterval() {}, alert() {}, fetch:api
  });
  const run = script => vm.runInContext(script, context);
  for (const [,file,inline] of source('finwise.html').matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    await run(file ? source(file) : inline);
  }
  assert.match(element('main').innerHTML, /Spending by category/);
  return {run, element, storage};
}

test('a new tracker previews data without saving it, and new entries exclude the samples', async () => {
  const {run, element, storage} = await app();
  assert.equal(storage.size, 0);
  assert.equal(run('preview'), true);
  assert.ok(run('Finance.validState(S)'));
  assert.equal(run('summary().months[month].exp'), 42850);
  run('quickAdd()');
  const fields = {description:'Lunch', date:'2026-07-02', amount:'38.75', kind:'-1', category:'Food'};
  for (const [id, value] of Object.entries(fields)) element(id).value = value;
  element('quick-form').onsubmit({preventDefault() {}});
  assert.equal(run('preview'), false);
  assert.equal(run('S.bal'), -38.75);
  assert.equal(run('S.tx.length'), 1);
  assert.equal(run('month'), '2026-07');
  run('editBalance()');
  element('balance').value = '112.75';
  element('balance-form').onsubmit({preventDefault() {}});
  const reloaded = await app({storage});
  assert.equal(reloaded.run('S.bal'), 112.75);
  assert.equal(reloaded.run('monthly()[month].exp'), 38.75);
  reloaded.run('drill(0)');
  assert.match(reloaded.element('dialog').innerHTML, /Lunch/);
});

test('statement import preserves balances, deduplicates, and supports monthly drill-down', async () => {
  const {run, element} = await app();
  run(`const rowsToAdd = [
      {Date:'01/04/2026', Description:'Salary', Amount:500, Balance:500},
      {Date:'03/04/2026', Description:'Cafe <L>', Amount:-20, Balance:480},
      {Date:'01/05/2026', Description:'Cafe <L>', Amount:-22, Balance:458}
    ]; readRows(rowsToAdd); readRows(rowsToAdd);`);
  assert.equal(run('S.tx.length'), 3);
  assert.equal(run('S.bal'), 458);
  assert.equal(run('monthly()[month].exp'), 22);
  run("month='2026-04';render();drill(0)");
  assert.match(element('dialog').innerHTML, /Cafe &#60;L&#62;/);
  assert.match(element('dialog').innerHTML, /₹20/);
  assert.doesNotMatch(element('dialog').innerHTML, /₹22/);
});

test('imports existing browser data once and saves edits in revision order', async () => {
  const existing = {...Finance.empty(), bal:900, extra:'50'};
  const storage = new Map([['finwise',JSON.stringify(existing)]]);
  const writes = [];
  const api = async (url, options) => {
    if (!options) return Response.json({revision:0, state:null, summary:null});
    const {revision, state} = JSON.parse(options.body);
    writes.push({revision, state});
    return Response.json({revision:revision+1, summary:Finance.summarize(state, '2026-01-01')});
  };
  const {run} = await app({storage, api});
  await run('S.bal = 450; save(); S.bal = 200; save(); pending');
  assert.deepEqual(writes.map(w => w.revision), [0,1,2]);
  assert.deepEqual(writes[0].state, existing);
  assert.equal(writes[2].state.bal, 200);
  assert.equal(run('dirty'), false);
});

test('reset stays empty after a reload and all earlier pages remain accessible', async () => {
  const first = await app();
  first.run('resetTracker()');
  const storage = first.storage;
  const {run, element} = await app({storage});
  assert.equal(run('preview'), false);
  assert.equal(run('Object.keys(PAGES).length'), 10);
  for (const p of ['Transactions','Spending','Autopay','Cash flow','Goals','Debts','Health','What-if','Assistant','Dashboard']) {
    run(`navigate('${p}')`);
    assert.ok(element('main').innerHTML.includes(`<h1>${p}</h1>`));
  }
});

test('backup restoration keeps recurring reminders and all existing fields', async () => {
  const {run, storage} = await app();
  await run(`const backup = sampleData();
    backup.extra = '150';
    backup.scen.push({n:'New scenario', once:50, emi:10});
    backup.rec[0].day = new Date().getDate();
    restoreBackup({text:async () => JSON.stringify(backup)})`);
  assert.equal(storage.get('finwise'), run('JSON.stringify(backup)'));
  assert.match(run('reminders()'), /Netflix/);
  run('handleReminder(0, true)');
  assert.doesNotMatch(run('upcomingPayments()'), /Netflix/);
  assert.equal(JSON.parse(storage.get('finwise')).rec[0].cancel, true);
});

test('a conflicting save keeps local edits available for backup and stops new writes', async () => {
  let count = 0;
  const api = async (url, options) => {
    if (!options) return Response.json({revision:4, state:Finance.empty()});
    count++;
    return Response.json({error:'Conflict'}, {status:409});
  };
  const {run, element} = await app({api});
  await run('S.bal = 100; save(); S.bal = 200; save(); pending');
  assert.equal(count, 1);
  assert.equal(run('dirty'), true);
  assert.equal(run('S.bal'), 200);
  assert.equal(element('storage-error').hidden, false);
  assert.equal(element('retry').hidden, true);
});
