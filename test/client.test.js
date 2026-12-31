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
    innerHTML:'', value:'', checked:false, close() {}, showModal() {},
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

test('statement imports cannot create or change manual payments or loans', async () => {
  const {run, element, storage} = await app();
  run("navigate('Autopay'); paymentEditor()");
  assert.doesNotMatch(element('main').innerHTML, /Import statement|Detect from transactions/);
  for (const [id,value] of Object.entries({rn:'Hotstar',ra:'499',rt:'Subscription',re:'30',rs:'2026-12-01'})) {
    element(id).value = value;
  }
  element('payment-form').onsubmit({preventDefault() {}});
  const before = run('JSON.stringify(S.rec)');
  assert.equal(run('S.rec.length'), 1);
  run(`readRows(['01','02'].flatMap(m => [['Hotstar','Subscriptions'],['Power','Bills'],['Car EMI','EMI']]
    .map(([Description,Category]) => ({Date:'2026-'+m+'-01',Description,Category,Amount:-800}))))`);
  assert.equal(run('S.tx.length'), 6);
  assert.equal(run('S.loans.length'), 0);
  assert.equal(run('JSON.stringify(S.rec)'), before);
  const reload = await app({storage});
  assert.equal(reload.run('JSON.stringify(S.rec)'), before);
});

test('start date drives the preview, upcoming payments and all 90 forecast days', async () => {
  const {run,element,storage} = await app();
  run(`const RealDate = Date;
    Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : [2026,11,30,12])); }
    };
    navigate('Autopay'); paymentEditor()`);
  assert.match(element('dialog').innerHTML, /value="30" selected>Every 30 days/);
  for (const [id,value] of Object.entries({rn:'Video',ra:'499',rt:'Subscription',re:'30',rs:'2026-12-01'})) {
    element(id).value = value;
  }
  element('re').onchange();
  assert.equal(element('rd').disabled, true);
  assert.equal(element('rs').disabled, false);
  assert.match(element('ap-preview').innerHTML, /31 Dec 2026.*30 Dec 2026/s);
  const submit = () => element('payment-form').onsubmit({preventDefault() {}});
  element('rs').value = '2026-02-30';
  submit();
  assert.equal(run('S.rec.length'), 0);
  element('rs').value = '2026-12-01';
  run(`const notices = [];
    window.Notification = globalThis.Notification = class {
      static permission = 'granted';
      constructor(text) { notices.push(text); }
    }`);
  submit();
  assert.equal(run('notify(); notices.length'), 1);
  assert.match(run('notices[0]'), /Video.*tomorrow/);
  assert.match(element('main').innerHTML, /Every 30 days/);
  assert.match(run('upcomingPayments()'), /Video.*Tomorrow/s);
  assert.match(run('reminders()'), /Video.*tomorrow/);
  assert.equal(run('paymentsOn("2027-01-01").length'), 0);
  assert.equal(run('weeksOf(forecast().points).flatMap(w => w.due.map(x => x.date)).join()'),
    '2026-12-31,2027-01-30,2027-03-01');
  assert.equal(run('forecast().points.at(-1).bal'), -1497);
  const reload = await app({storage});
  reload.run("navigate('Autopay'); paymentEditor(0)");
  assert.match(reload.element('dialog').innerHTML, /value="2026-12-01"/);
  for (const [id,value] of Object.entries({rn:'Video',ra:'499',rt:'Bill',re:'30',rd:'12'})) {
    reload.element(id).value = value;
  }
  reload.element('rt').onchange();
  assert.equal(reload.element('rs').disabled, true);
  assert.equal(reload.element('re').value, '1');
  reload.element('payment-form').onsubmit({preventDefault() {}});
  assert.equal(reload.run('S.rec[0].startDate'), undefined);
  assert.equal(reload.run('S.rec[0].day'), 12);
  assert.equal(reload.run('Finance.validState(S)'), true);
});

test('Autopay validates due days, edits yearly renewals and deletes saved payments', async () => {
  const {run,element,storage} = await app();
  run("navigate('Autopay'); paymentEditor()");
  const submit = () => element('payment-form').onsubmit({preventDefault() {}});
  for (const [id,value] of Object.entries({rn:'Cloud',ra:'1200',rt:'Subscription',re:'12',rd:'32',rm:'4'})) {
    element(id).value = value;
  }
  submit();
  assert.equal(run('S.rec.length'), 0);
  element('rd').value = '31';
  submit();
  assert.equal(run('nextDue(S.rec[0]).getDate()'), 30);
  run('paymentEditor(0)');
  element('ra').value = '1500';
  element('ap-used').checked = true;
  submit();
  const reload = await app({storage});
  assert.equal(reload.run('S.rec[0].a'), 1500);
  assert.equal(reload.run('S.rec[0].mon'), 4);
  reload.run("navigate('Autopay'); paymentEditor(0)");
  reload.element('ap-delete').onclick();
  assert.equal(reload.run('S.rec.length'), 0);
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
    S.rec.push({n:'30-day plan', a:499, startDate:'2026-12-02', intervalDays:30, type:'Subscription', used:true});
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
  assert.match(messages[1].text, /30-day plan/);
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

test('sample statement and repeats retain notes and balance while filtering dashboard, spending and assistant', async () => {
  const {run,element,storage} = await app();
  const [header, ...lines] = source('finwise-sample.csv').trim().split(/\r?\n/);
  const data = lines.map(line => Object.fromEntries(line.split(',').map((v,i) => [header.split(',')[i],v])));
  run(`const sample = ${JSON.stringify(data)};readRows(sample);readRows(sample)`);
  assert.equal(run('S.tx.length'),10);
  assert.equal(run('S.bal'),36000);
  assert.equal(run('monthly()[month].inc'),50000);
  assert.equal(run('monthly()[month].exp'),20000);
  assert.equal(run('summary().lending.receive'),3000);
  assert.equal(run('summary().lending.pay'),9000);
  assert.equal(run('S.tx[7].note'),'Repay');
  assert.doesNotMatch(run('recentTransactions()'), /Rahul|Priya/);
  assert.equal(run("moneyFacts('spending').spendingByCategoryAllTime.Lend"),undefined);
  run("navigate('Spending')");
  assert.doesNotMatch(element('main').innerHTML, /<td>Lend|<td>Repay/);
  const reload = await app({storage});
  reload.run("navigate('Borrowed & Lent')");
  assert.match(reload.element('main').innerHTML, /Rahul/);
  assert.match(reload.element('main').innerHTML, /Priya/);
  assert.equal(reload.run('summary().lending.net'),-6000);
});

test('legacy reimports restore missing notes and corrections persist without affecting cash', async () => {
  const legacy = {...Finance.empty(), bal:740, tx:[{n:'UPI to Arun',d:'2026-01-10',a:-260,c:'Other'}]};
  const {run,element,storage} = await app({storage:new Map([['finwise',JSON.stringify(legacy)]])});
  const rows = [{Date:'2026-01-10',Description:'UPI to Arun',Debit:260,Note:'Lend',Remarks:'book fund',UTR:'T1'}];
  run(`readRows(${JSON.stringify(rows)});navigate('Borrowed & Lent');transferEditor(0)`);
  assert.equal(run('S.tx.length'),1);
  assert.equal(run('S.tx[0].remarks'),'book fund');
  assert.equal(run('summary().lending.receive'),260);
  element('transfer-kind').value='Regular';
  element('transfer-form').onsubmit({preventDefault() {}});
  const reload = await app({storage});
  reload.run(`readRows(${JSON.stringify(rows)})`);
  assert.equal(reload.run('S.bal'),740);
  assert.equal(reload.run('summary().lending.receive'),0);
  assert.equal(reload.run('averages().exp'),260);
  assert.equal(reload.run('S.tx[0].note'),'Lend');
});

test('Transactions uses one Category dropdown for transfers, corrections and regular categories', async () => {
  const {run,element,storage} = await app();
  run(`readRows([
    {Date:'2026-01-01',Description:'UPI to Anu',Note:'Lend',Amount:-300},
    {Date:'2026-02-01',Description:'UPI from Anu',Amount:100}
  ]); navigate('Transactions')`);
  const table = element('list').innerHTML;
  assert.match(table, /<th>Category<\/th><th>Amount<\/th><th><\/th>/);
  assert.doesNotMatch(table, /<th>Borrowed|Classify/);
  const debit = run('transactionCategory(S.tx[0],0)');
  assert.match(debit, /value="Lent" selected/);
  assert.match(debit, /value="Repaid"/);
  assert.doesNotMatch(debit, /value="Borrowed"|value="Recovered"/);
  const credit = run('transactionCategory(S.tx[1],1)');
  assert.match(credit, /value="Borrowed"/);
  assert.match(credit, /value="Recovered"/);
  assert.doesNotMatch(credit, /value="Lent"|value="Repaid"/);
  run("const categorySelect = {value:'Recovered'}; changeTransactionCategory(1,categorySelect)");
  assert.equal(run('categorySelect.value'),'regular:Other');
  assert.match(element('dialog').innerHTML,/value="Recovered" selected/);
  assert.equal(run('averages().inc'),100);
  element('transfer-kind').value = 'Recovered';
  element('transfer-person').value = 'Anu';
  element('transfer-form').onsubmit({preventDefault() {}});
  assert.equal(run('summary().lending.receive'),200);
  assert.equal(run('averages().inc'),0);
  run("changeTransactionCategory(0,{value:'Edit'})");
  assert.match(element('dialog').innerHTML,/value="Lent" selected/);
  run("changeTransactionCategory(0,{value:'regular:Food'})");
  assert.equal(run('averages().exp'),300);
  assert.equal(run('summary().lending.receive'),0);
  assert.match(element('list').innerHTML,/value="regular:Food" selected/);
  const reload = await app({storage});
  reload.run("navigate('Transactions'); changeTransactionCategory(0,{value:'Automatic'})");
  assert.equal(reload.run('summary().lending.receive'),200);
  assert.equal(reload.run('averages().exp'),0);
  assert.equal(reload.run('S.tx[0].note'),'Lend');
  assert.equal(reload.run('S.bal'),-200);
});

test('same-file duplicates and overlapping statements apply signed amounts just once without balances', async () => {
  const {run} = await app();
  run(`const credit = {Date:'2026-02-01',Description:'GPay from Jia',Narration:'Repay',Credit:100,UTR:'A1'};
    const debit = {Date:'2026-01-02',Description:'UPI to Jia',Remark:'lend',Debit:300,UTR:'D1'};
    readRows([credit,credit]);readRows([debit,credit,{...debit,UTR:'D2'}]);readRows([debit]);`);
  assert.equal(run('S.tx.length'),3);
  assert.equal(run('S.bal'),-500);
  assert.equal(run('summary().lending.receive'),500);
  assert.equal(run('summary().lending.entries[0].remaining'),200);
});

test('new manual transfers reconcile with statement rows, retaining the due date and both notes', async () => {
  const {run,element} = await app();
  run("navigate('Borrowed & Lent');transferEditor()");
  for (const [key,value] of Object.entries({kind:'Borrowed',person:'Shiv',date:'2026-02-01',
    due:'2026-03-15',amount:'500',note:'For train fare'})) element('transfer-'+key).value = value;
  element('transfer-form').onsubmit({preventDefault() {}});
  assert.equal(run('S.bal'),500);
  run(`const feed = [{Date:'2026-02-01',Description:'UPI from Shiv',Credit:500,Note:'Lend'},
    {Date:'2026-03-02',Description:'UPI to Shiv',Debit:200,Note:'Repay'}];
    readRows(feed);readRows(feed);`);
  assert.equal(run('S.tx.length'),2);
  assert.equal(run('S.bal'),300);
  assert.equal(run('summary().lending.pay'),300);
  assert.equal(run('S.tx[0].transfer.due'),'2026-03-15');
  assert.match(element('main').innerHTML,/For train fare/);
  assert.equal(run('S.tx[0].note'),'Lend');
});

test('a matched manual transfer can close a statement, even with another payment that day', async () => {
  const {run} = await app();
  run(`S.tx.push({n:'Jia',a:-300,d:'2026-02-01',c:'Other',manualTransfer:true,
      transfer:{kind:'Lent',person:'Jia'}});
    S.bal = -300;
    const statement = [
      {Date:'2026-01-31',Description:'Salary',Amount:1500,Balance:1500},
      {Date:'2026-02-01',Description:'UPI to Arun',Note:'Lend',Amount:-100,Balance:1400},
      {Date:'2026-02-01',Description:'UPI to Jia',Note:'Lend',Amount:-300,Balance:1100}
    ];
    readRows(statement); readRows(statement);`);
  assert.equal(run('S.tx.length'),3);
  assert.equal(run('S.bal'),1100);
  assert.equal(run('summary().lending.receive'),400);
  assert.equal(run('month'),'2026-02');
  assert.equal(run('averages().inc'),1500);
});

test('deleting a recovery reopens the loan and deleting older history leaves cash unchanged', async () => {
  const {run,element} = await app();
  run(`readRows([{Date:'2026-02-01',Description:'Salary',Credit:1000,Balance:1000}]);
    readRows([{Date:'2026-01-10',Description:'UPI to Jia',Note:'Lend',Debit:300,Balance:700}]);
    readRows([{Date:'2026-03-01',Description:'UPI from Jia',Note:'Repay',Credit:300}]);
    navigate('Transactions'); rows('Recovered');`);
  assert.match(element('list').innerHTML,/deleteTx\(2\)/);
  assert.equal(run('S.bal'),1300);
  assert.equal(run('summary().lending.receive'),0);
  run('confirm = () => false; deleteTx(2)');
  assert.equal(run('S.tx.length'),3);
  run('confirm = () => true; deleteTx(2)');
  assert.equal(run('S.bal'),1000);
  assert.equal(run('summary().lending.receive'),300);
  run('deleteTx(1)');
  assert.equal(run('S.bal'),1000);
  assert.equal(run('summary().lending.entries.length'),0);
  assert.equal(run('averages().inc'),1000);
});

test('personal transfers cannot mark or reverse a matching bank EMI', async () => {
  const {run} = await app();
  run(`S.bal = 3000;
    Debt.add(S, {n:'Car loan', p:1000, r:0, e:1000, day:5});
    readRows([{Date:'2026-02-05',Description:'Car loan EMI',Note:'Lend',Debit:1000}]);
    Debt.pay(S,0,'2026-02-05'); save(); navigate('Transactions')`);
  assert.equal(run('S.tx.length'),2);
  assert.equal(run('S.bal'),1000);
  run('deleteTx(0)');
  assert.equal(run('S.bal'),2000);
  assert.equal(run('S.loans[0].closed'),true);
  assert.equal(run('summary().lending.receive'),0);
  run('deleteTx(0)');
  assert.equal(run('S.bal'),3000);
  assert.equal(run('S.loans[0].p'),1000);
  assert.equal(run('S.rec.length'),1);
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
  assert.equal(run('Object.keys(PAGES).length'), 11);
  run("navigate('Borrowed & Lent')");
  assert.match(element('main').innerHTML, /Money to receive/);
  for (const p of ['Transactions','Spending','Autopay','Cash flow','Goals','Debts','Health','Check scenarios','Assistant','Dashboard']) {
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
