const assert = require('node:assert/strict');
const {readFileSync, mkdtempSync, unlinkSync, rmdirSync} = require('node:fs');
const {once} = require('node:events');
const {tmpdir} = require('node:os');
const {startServer} = require('../server');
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
    querySelectorAll() { return []; }, setAttribute() {}, removeAttribute() {}, focus() {},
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
    setInterval() {}, alert() {}, confirm: () => true, fetch:api
  });
  const run = script => vm.runInContext(script, context);
  for (const [,file,inline] of source('finwise.html').matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    await run(file ? source(file) : inline);
  }
  assert.match(element('main').innerHTML, /Spending by category/);
  return {run, element, storage};
}

test('a new tracker starts empty and keeps real entries after a reload', async () => {
  const {run, element, storage} = await app();
  assert.equal(run('S.tx.length'), 0);
  run('quickAdd()');
  const fields = {description:'Lunch', date:'2026-07-02', amount:'38.75', kind:'-1', category:'Food'};
  for (const [id, value] of Object.entries(fields)) element(id).value = value;
  element('quick-form').onsubmit({preventDefault() {}});
  const reloaded = await app({storage});
  assert.equal(reloaded.run('S.tx.length'), 1);
  assert.equal(reloaded.run('S.bal'), -38.75);
});

test('Autopay uses the signed-in email and enables reminders only after verification', async () => {
  const settings = {configured:true, email:'reader@example.com', enabled:false, pending:false};
  const requests = [];
  const api = async (url, options) => {
    if (url.startsWith('/api/dashboard')) return Response.json({revision:0, user:{id:17, name:'Reader'}});
    assert.equal(url, '/api/reminders');
    assert.equal(options.headers['X-FinWise-User'], '17');
    const body = JSON.parse(options.body || '{}');
    requests.push(body);
    if (body.action === 'request') settings.pending = true;
    if (body.action === 'verify') {
      if (body.code !== '012345') return Response.json({error:'Incorrect code'}, {status:400});
      settings.pending = false;
      settings.enabled = true;
    }
    if (body.action === 'disable') settings.enabled = false;
    return Response.json(settings);
  };
  const {run, element} = await app({api});
  const panel = element('email-reminders');
  await run('loadEmailReminders()');
  assert.match(panel.innerHTML, /reader@example.com/);
  assert.match(panel.innerHTML, /Send verification code/);
  await run("loadEmailReminders('request')");
  assert.equal(requests[1].timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.match(panel.innerHTML, /Verify and enable/);
  element('reminder-code').value = '000000';
  await run("loadEmailReminders('verify')");
  assert.equal(element('reminder-error').textContent, 'Incorrect code');
  assert.doesNotMatch(panel.innerHTML, /Turn off emails/);
  element('reminder-code').value = '012345';
  await run("loadEmailReminders('verify')");
  assert.match(panel.innerHTML, /Turn off emails/);
  await run("loadEmailReminders('disable')");
  assert.match(panel.innerHTML, /Send verification code/);
  assert.ok(requests.every(body => !('email' in body)));
});

test('email settings show missing provider and delivery errors without implying success', async () => {
  const {run, element} = await app();
  run("navigate('Autopay')");
  assert.match(element('email-reminders').innerHTML, /Sign in through the FinWise server/);
  const unavailable = run("reminderPanel({configured:false})");
  assert.match(unavailable, /Unavailable/);
  assert.doesNotMatch(unavailable, /Send verification code/);
  assert.match(run("reminderPanel({configured:true, enabled:true, failed:true})"), /Delivery failed/);
});

test('verified Autopay settings survive restart and send with the browser closed', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'finwise-email-'));
  const file = join(dir, 'tracker.sqlite');
  const messages = [];
  const options = {
    now: () => Date.parse('2026-12-31T03:29:00Z'),
    mailer: async message => { messages.push(message); }
  };
  let server;
  async function start() {
    server = startServer(file, options);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  const close = () => new Promise(resolve => server.close(resolve));
  t.after(async () => {
    if (server?.listening) await close();
    unlinkSync(file);
    rmdirSync(dir);
  });
  await start();
  const root = 'http://127.0.0.1:' + server.address().port;
  const registration = await fetch(root + '/api/register', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:'Demo User', email:'demo@example.com', password:'JustForTest9'})
  });
  assert.equal(registration.status, 201);
  const cookie = registration.headers.get('set-cookie').split(';')[0];
  const api = (path, init) => fetch(root + path, {...init, headers:{...init?.headers, cookie}});
  const {run, element} = await app({api});
  await run(`S.rec.push({n:'Test subscription', a:125, day:1, every:1, mon:1, type:'Subscription', used:true});
    save(); pending`);
  // Fix the browser zone so this test runs identically on machines outside India.
  run("Intl.DateTimeFormat = () => ({resolvedOptions: () => ({timeZone:'Asia/Kolkata'})})");
  await run("loadEmailReminders('request')");
  assert.equal(messages.length, 1);
  element('reminder-code').value = messages[0].text.match(/\b\d{6}\b/)[0];
  await run("loadEmailReminders('verify')");
  assert.match(element('email-reminders').innerHTML, /Turn off emails/);
  await close();
  await start();
  assert.equal(messages.length, 1);
  await close();
  options.now = () => Date.parse('2026-12-31T03:30:00Z');
  await start();
  assert.equal(messages.length, 2);
  assert.equal(messages[1].to, 'demo@example.com');
  assert.match(messages[1].text, /Test subscription/);
  assert.match(messages[1].text, /2027-01-01/);
  await close();
  await start();
  assert.equal(messages.length, 2);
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

test('server mode ignores browser data and saves edits in revision order', async () => {
  const storage = new Map([['finwise', JSON.stringify({...Finance.empty(), bal:900})]]);
  const writes = [];
  const api = async (url, options) => {
    if (!options) return Response.json({revision:0, state:null, summary:null, user:{id:1, name:'A'}});
    const {revision, state} = JSON.parse(options.body);
    writes.push({revision, state});
    return Response.json({revision:revision+1, summary:Finance.summarize(state, '2026-01-01')});
  };
  const {run} = await app({storage, api});
  assert.equal(run('S.bal'), 0);
  await run('S.bal = 450; save(); S.bal = 200; save(); pending');
  assert.deepEqual(writes.map(w => w.revision), [0,1]);
  assert.equal(writes[1].state.bal, 200);
  assert.equal(run('dirty'), false);
});

test('reset stays empty after a reload and all earlier pages remain accessible', async () => {
  const first = await app();
  first.run('resetTracker()');
  const storage = first.storage;
  const {run, element} = await app({storage});
  assert.equal(run('S.tx.length'), 0);
  assert.equal(run('Object.keys(PAGES).length'), 10);
  for (const p of ['Transactions','Spending','Autopay','Cash flow','Goals','Debts','Health','What-if','Assistant','Dashboard']) {
    run(`navigate('${p}')`);
    assert.ok(element('main').innerHTML.includes(`<h1>${p}</h1>`));
  }
});

test('backup restoration keeps recurring reminders and all existing fields', async () => {
  const {run, storage} = await app();
  await run(`const backup = Finance.empty();
    backup.rec.push({n:'Netflix', a:649, day:1, every:1, mon:1, type:'Subscription', used:true});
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
