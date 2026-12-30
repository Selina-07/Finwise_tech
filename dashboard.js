// The preview is generated in memory and never merged into a personal tracker.
function sampleData() {
  const s = Finance.empty();
  const now = new Date();
  const income = [58000, 71500, 62000, 81500, 76000, 85000];
  const spending = [31750, 46500, 38200, 52350, 46900, 42850];
  income.forEach((pay, i) => {
    const end = i === 5 ? now : new Date(now.getFullYear(), now.getMonth() + i - 4, 0);
    function tx(daysAgo, n, a, c = category(n)) {
      const d = new Date(end);
      d.setDate(Math.max(1, end.getDate() - daysAgo));
      s.tx.push({d: ymd(d), n, a, c});
    }
    tx(30, 'Salary', pay - 12000);
    tx(28, 'House rent', -15000, 'Housing');
    tx(25, 'Bike loan EMI', -4200);
    tx(22, 'Spotify Premium', -119);
    tx(19, 'Netflix', -649);
    tx(16, 'Gym membership', -1250);
    tx(13, 'Metro & fuel', -4060);
    tx(10, 'Food & dining', -(spending[i] - 30128), 'Food');
    tx(7, 'Myntra', -1500);
    tx(3, 'Uber', -420);
    tx(2, 'Freelance payment', 12000);
    tx(1, 'Amazon', -2250);
    tx(0, 'Swiggy', -680);
  });
  s.bal = 124850;
  s.loans = [{n:'Bike loan', p:80000, r:12, e:4200}, {n:'Phone loan', p:20000, r:18, e:1800}];
  s.goals = [{n:'Emergency fund', t:100000, s:48500, m:12}, {n:'New laptop', t:50000, s:24000, m:8}];
  s.rec = [
    ['Netflix', 649, 'Subscription', 2], ['Spotify Premium', 119, 'Subscription', 4],
    ['Bike loan EMI', 4200, 'EMI', 7], ['House rent', 15000, 'Bill', 10],
    ['Gym membership', 1250, 'Subscription', 15]
  ].map(([n, a, type, days]) => {
    const due = new Date(now);
    due.setDate(due.getDate() + days);
    return {n, a, day: due.getDate(), type, every: 1, mon: 1, used: true, old: a};
  });
  return s;
}

const paths = {
  Dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  Transactions: 'M3 7h17m-5-5 5 5-5 5M21 17H4m5-5-5 5 5 5',
  Spending: 'M10 3a9 9 0 1 0 11 11H10z M14 2v8h8a9 9 0 0 0-8-8Z',
  Autopay: 'M20 7v5h-5m-11 5v-5h5M4.8 8a8 8 0 0 1 15 3m-15.6 2a8 8 0 0 0 15 3',
  'Cash flow': 'M3 18l6-7 4 4 8-10m-7 0h7v7',
  Goals: 'M20.5 9A9 9 0 1 1 15 3.5M16.8 11a5 5 0 1 1-3.8-3.8M12 12l6-6m-1 1V4l3-3v3h3l-3 3Z',
  Debts: 'M2 7q0-2 2-2h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2zM2 10h20M6 15h4',
  Health: 'M2 12h5l3-9 4 18 3-9h5',
  'What-if': 'M3 6h5m4 0h9M3 18h9m4 0h5M8 3h4v6H8zM12 15h4v6h-4z',
  Assistant: 'm9 5 2.6 6.4L18 14l-6.4 2.6L9 23l-2.6-6.4L0 14l6.4-2.6ZM18 1l1.5 4.5L24 7l-4.5 1.5L18 13l-1.5-4.5L12 7l4.5-1.5Z',
  database: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  menu: 'M3 6h18M3 12h18M3 18h18',
  calendar: 'M3 6q0-2 2-2h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2zM3 10h18M8 2v4m8-4v4',
  chevron: 'm6 9 6 6 6-6',
  bell: 'M5.5 10a6.5 6.5 0 0 1 13 0c0 5 2.5 6 2.5 7H3c0-1 2.5-2 2.5-7ZM10 20a2.5 2.5 0 0 0 4 0M12 2v1.5',
  upload: 'M12 16V3M6 9l6-6 6 6M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  plus: 'M12 5v14M5 12h14',
  wallet: 'M20 9V7H5a2 2 0 0 1-.3-4H18v4M3 5v14q0 2 2 2h15v-4M22 11v6h-5a3 3 0 0 1 0-6zM17 14h.1',
  edit: 'M14 5l5 5M4 15 16 3q1-1 2 0l3 3q1 1 0 2L9 20l-6 1Z',
  in: 'M19 5 5 19M5 7v12h12',
  out: 'M5 19 19 5M7 5h12v12',
  right: 'M4 12h16m-6-6 6 6-6 6',
  down: 'm4 6 6 6 4-4 7 8m-7 0h7V9',
  close: 'm6 6 12 12M6 18 18 6',
  house: 'M3 10 12 3l9 7v11h-6v-7H9v7H3z',
  bag: 'M4 7h16l1 14H3zM8 10V6a4 4 0 0 1 8 0v4',
  food: 'M4 3v6q0 3 3 3t3-3V3M7 3v18M19 3c-4 2-5 7-4 11h4m0-11v18',
  car: 'M3 11 6 5h12l3 6v7H3zM3 11h18M6 15h1m10 0h1M5 18v2m14-2v2',
  briefcase: 'M3 7h18v13H3zM8 7V4h8v3M3 12q9 3 18 0M12 12v3',
  flask: 'M9 3h6m-5 0v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 14h8',
  check: 'M4 12l5 5L20 6'
};

function icon(name, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

const logo = `<svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
  <path d="M2 10 8 2h27l-6 8H2Z" fill="#b7a6ff"/>
  <path d="M2 14h24l-6 8H2z" fill="#967bff"/>
  <path d="M2 14h10v14l-10 7Z" fill="#7754ff"/>
</svg>`;
let range = 6;
function navigate(to) {
  page = to;
  $('dialog').close();
  toggleNav(false);
  render();
  window.scrollTo(0, 0);
}
function toggleNav(open) {
  document.body.classList.toggle('menu-open', open);
  if (open) $('nav').querySelector('[aria-current]').focus();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') toggleNav(false);
});

function renderShell() {
  const links = pages => pages.map(p =>
    `<button ${p === page ? 'aria-current="page"' : ''} onclick="navigate('${p}')">${icon(p)}${p}</button>`
  ).join('');
  $('nav').innerHTML = `
    <div class="brand">${logo}FinWise</div>
    <div class="nav-group"><span>Overview</span>${links(['Dashboard', 'Transactions', 'Spending', 'Autopay'])}</div>
    <div class="nav-group"><span>Planning</span>${links(['Cash flow', 'Goals', 'Debts', 'Health', 'What-if'])}</div>
    <div class="nav-group assistant">${links(['Assistant'])}</div>
    <div class="nav-bottom">
      ${preview ? `<button class="personal" onclick="useMyData()">${icon('plus', 18)}Use my data</button>` : ''}
      <button onclick="manageData()">${icon('database')}Manage data</button>
    </div>`;
  $('main').innerHTML = `
    <header>
      <div class="heading">
        <button class="plain mobile-menu" onclick="toggleNav(true)" aria-label="Open navigation">${icon('menu',24)}</button>
        <h1>${esc(page)}</h1>
        ${preview ? `<button class="sample" onclick="manageData()" title="Previewing sample data">${icon('flask',14)}Sample data</button>` : ''}
      </div>
      <div class="controls">
        ${page === 'Dashboard' ? monthPicker() : ''}
        <button class="import" onclick="openImport()" aria-label="Import statement">${icon('upload',18)}<span>Import</span></button>
        ${page === 'Dashboard' ? `<button class="go" onclick="quickAdd()" aria-label="Add transaction">${icon('plus',19)}<span>Add<span class="full-label"> transaction</span></span></button>` : ''}
        <button class="bell ${alerts().length ? 'has-alerts' : ''}" aria-label="Alerts" title="Alerts" onclick="openAlerts()">${icon('bell')}</button>
      </div>
    </header>`;
}

const formatMonth = (k, style = 'long') => new Date(k+'-01T00:00:00').toLocaleDateString('en-IN',
  style === 'short' ? {month: style} : {month: style, year: 'numeric'});
const shortDate = d => d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
function picker(label, values, selected, handler, glyph = '') {
  return `<label class="picker">${glyph}
    <select aria-label="${label}" onchange="${handler}">${values.map(([value, name]) =>
      `<option value="${value}" ${selected === value ? 'selected' : ''}>${name}</option>`).join('')}</select>
    ${icon('chevron',15)}</label>`;
}
function monthPicker() {
  const keys = Object.keys(monthly()).sort().reverse();
  if (!keys.includes(month)) month = keys[0] || ymd(new Date()).slice(0,7);
  if (!keys.length) keys.push(month);
  return picker('Month', keys.map(k => [k, formatMonth(k)]), month, 'month=this.value;render()', icon('calendar',17));
}
function changeLabel(value, previous, expense) {
  if (!previous) return '<span>No comparison available</span>';
  const diff = (value - previous) / previous * 100;
  const direction = diff < 0 ? 'down' : 'Cash flow';
  return `<span class="trend ${diff && (diff > 0) === expense ? 'negative' : ''}">
    ${diff ? icon(direction, 14) : ''}${Math.abs(diff).toFixed(1)}%</span> vs last month`;
}
function previousMonth() {
  const [year, m] = month.split('-').map(Number);
  return monthly()[ymd(new Date(year, m - 2, 1)).slice(0, 7)];
}

function metrics(cur) {
  const prev = previousMonth();
  const {saved, target} = summary();
  const percent = target > 0 ? Math.round(100 * saved / target) : 0;
  const tile = (to, name, glyph, value, detail) => `
    <button class="panel metric" onclick="navigate('${to}')">
      <span class="metric-label"><span class="tile-icon ${glyph}">${icon(glyph)}</span>${name}</span>
      <strong>${money(value)}</strong>
      <span class="metric-detail">${detail}</span>
    </button>`;
  const waves = Array.from({length: 27}, (_, i) =>
    `<path d="M${-60+i*5} 192 Q${80+i*3} ${90-i*2} 165 ${134-i*1.8} T345 ${-48+i*5}"/>`).join('');
  return `<div class="metrics">
    <section class="panel metric balance">
      <svg aria-hidden="true" class="waves" viewBox="0 0 300 160" preserveAspectRatio="none">${waves}</svg>
      <div class="metric-label"><span class="tile-icon">${icon('wallet')}</span>Current balance
        <button class="plain" onclick="editBalance()" title="Edit bank balance" aria-label="Edit bank balance">${icon('edit',17)}</button>
      </div>
      <strong>${money(S.bal)}</strong>
      <button class="plain metric-detail" onclick="navigate('Cash flow')">View cash flow ${icon('right',16)}</button>
    </section>
    ${tile('Transactions','Income','in',cur.inc, changeLabel(cur.inc, prev?.inc, false))}
    ${tile('Spending','Expenses','out',cur.exp, changeLabel(cur.exp, prev?.exp, true))}
    ${tile('Goals','Goal savings','Goals',saved, target > 0 ?
      `<span class="progress"><i style="width:${Math.max(0, Math.min(100,percent))}%"></i></span>${percent}% of target` :
      'Set a savings goal ' + icon('right',15))}
  </div>`;
}

function compactMoney(n) {
  const scale = n >= 10000000 ? [10000000,'Cr'] : n >= 100000 ? [100000,'L'] : n >= 1000 ? [1000,'k'] : [1,''];
  return '₹' + +(n / scale[0]).toFixed(2) + scale[1];
}
function historyPanel() {
  const data = monthly();
  const keys = Object.keys(data).sort();
  const end = Math.max(range, keys.indexOf(month) + 1);
  const visible = keys.slice(end-range, end);
  const peak = Math.max(1, ...visible.flatMap(k => [data[k].inc, data[k].exp]));
  const magnitude = 10 ** Math.floor(Math.log10(peak / 4));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * magnitude * 4 >= peak) * magnitude;
  const ticks = [0,1,2,3,4].map(i => `<div class="tick" style="bottom:${i*25}%"><span>${compactMoney(step*i)}</span></div>`);
  function group(k, i) {
    const {inc, exp} = data[k];
    const bar = (type, value) => `<i class="${type}" style="height:${value * 25 / step}%"></i>`;
    return `<button class="bar-group ${k === month ? 'selected' : ''}"
        onclick="month='${k}';render()" aria-label="${formatMonth(k)}, income ${money(inc)}, expenses ${money(exp)}">
      ${bar('income', inc)}${bar('expense', exp)}
      <span class="bar-month">${formatMonth(k,'short')}</span>
      <span class="tooltip ${i < 2 ? 'start' : i >= visible.length - 2 ? 'end' : ''}">
        <b>${formatMonth(k)}</b><span>Income ${money(inc)}</span><span>Expenses ${money(exp)}</span>
      </span>
    </button>`;
  }
  return `<section class="panel chart-panel history">
    <div class="panel-heading"><h2>Income &amp; expenses</h2>
      ${picker('Chart range', [3,6,12].map(n => [n, 'Last ' + n + ' months']), range, 'range=+this.value;render()')}</div>
    ${keys.length ? `
      <div class="legend"><i class="income"></i>Income<i class="expense"></i>Expenses</div>
      <div class="plot ${visible.length > 8 ? 'dense' : ''}">
        ${ticks.join('')}${visible.map(group).join('')}
      </div>
      <div class="surplus">${icon('Cash flow',16)} Average monthly surplus <b>${money(averages().left)}</b></div>`
      : emptyChart('Add a transaction to see income and expenses.', 'quickAdd()', 'Add transaction')}
  </section>`;
}

const palette = ['#7455ed','#ffa565','#38c4ac','#579af4','#ec80a5','#b6bdd1'];
function categories() {
  const cats = monthly()[month]?.cats || {};
  const sorted = Object.entries(cats).sort((a,b) => b[1] - a[1]);
  const groups = sorted.map(([name, value]) => ({name, value, members: [name]}));
  if (groups.length > palette.length) {
    const rest = groups.splice(palette.length - 1);
    groups.push({name: 'Remaining', value: sum(rest.map(g => g.value)), members: rest.map(g => g.name)});
  }
  return groups;
}
function spendingPanel(total) {
  const groups = categories();
  let start = 0;
  const slices = groups.map(({name, value}, i) => {
    const length = value / total * 100;
    const gap = groups.length === 1 ? 0 : Math.min(0.65, length * 0.15);
    const arc = `<circle cx="100" cy="100" r="83" pathLength="100" fill="none" stroke="${palette[i]}"
      stroke-width="30" stroke-dasharray="${length-gap} 100" stroke-dashoffset="${-start-gap/2}"
      transform="rotate(-90 100 100)" onclick="drill(${i})"><title>${esc(name)} ${money(value)}</title></circle>`;
    start += length;
    return arc;
  });
  return `<section class="panel chart-panel spending">
    <div class="panel-heading"><h2>Spending by category</h2>
      <button class="plain open" title="Open Spending" aria-label="Open Spending" onclick="navigate('Spending')">${icon('out',18)}</button>
    </div>
    ${total ? `<div class="breakdown">
      <div class="donut">
        <svg viewBox="0 0 200 200" aria-label="Spending by category">${slices.join('')}</svg>
        <div>Total spent<strong>${money(total)}</strong></div>
      </div>
      <div class="categories">${groups.map(({name, value}, i) => `
        <button class="plain" onclick="drill(${i})" title="${esc(name)} · ${money(value)}">
          <i style="background:${palette[i]}"></i><span>${esc(name)}</span><b>${+(value / total * 100).toFixed(1)}%</b>
        </button>`).join('')}</div>
    </div>` : emptyChart('Expenses for this month will appear here.', 'quickAdd()', 'Add expense')}
  </section>`;
}
function emptyChart(message, action, label) {
  return `<div class="empty">${icon('Spending',30)}<span>${message}</span>
    <button class="plain text-link" onclick="${action}">${label} ${icon('right',15)}</button></div>`;
}

function merchant(t) {
  const name = t.n.toLowerCase();
  const marks = {
    netflix: '<svg viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="#141414"/><path d="M13 31V9h5v21zm9-1V9h5v22z" fill="#b20710"/><path fill="#f10b18" d="m13 9 9 21 5 1-9-22Z"/></svg>',
    spotify: '<svg viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="#151719"/><circle cx="20" cy="20" r="14" fill="#1ed760"/><path d="M11 16q9-3 18 1m-17 4q8-3 15 1m-14 3q6-2 12 1" stroke="#151719" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>',
    amazon: '<svg viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="#232f3e"/><text x="12" y="25" fill="white" font-family="Arial" font-size="26" font-weight="bold">a</text><path d="M9 27q11 9 21 0m-4 0 5-1-1 5" fill="none" stroke="#ffab21" stroke-width="2" stroke-linecap="round"/></svg>',
    uber: '<svg viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="#111"/><text x="4" y="25" font-family="Inter,Arial" font-size="14" font-weight="600" fill="white">Uber</text></svg>'
  };
  const mark = Object.keys(marks).find(k => name.includes(k));
  if (mark) return `<span class="merchant">${marks[mark]}</span>`;
  const glyph = t.c === 'Income' ? 'briefcase' : t.c === 'Food' ? 'food' :
    t.c === 'Shopping' ? 'bag' : /rent/.test(name) ? 'house' : /emi/.test(name) ? 'Debts' :
    t.c === 'Travel' ? 'car' : t.type ? 'Autopay' : 'wallet';
  return `<span class="merchant ${glyph}">${icon(glyph)}</span>`;
}
function recentTransactions() {
  const tx = S.tx.filter(t => t.d.slice(0,7) === month).reverse().sort((a,b) => b.d.localeCompare(a.d)).slice(0,5);
  return `<section class="panel activity">
    <div class="panel-heading"><h2>Recent transactions</h2>${viewAll('Transactions')}</div>
    ${tx.length ? tx.map(t => `<div class="row transaction">
      ${merchant(t)}<div class="name"><b>${esc(t.n)}</b><span>${esc(t.c)}</span></div>
      <span class="category">${esc(t.c)}</span><span class="date">${shortDate(new Date(t.d+'T00:00:00'))}</span>
      <b class="amount ${t.a > 0 ? 'g' : ''}">${t.a > 0 ? '+' : '−'}${money(Math.abs(t.a))}</b>
    </div>`).join('') : emptyChart('No transactions this month.', 'openImport()', 'Import statement')}
  </section>`;
}
function upcomingPayments() {
  const upcoming = S.rec.filter(r => !r.cancel).map(r => [nextDue(r),r]).sort((a,b) => a[0]-b[0]).slice(0,6);
  return `<section class="panel activity">
    <div class="panel-heading"><h2>Upcoming payments</h2>${viewAll('Autopay')}</div>
    ${upcoming.length ? upcoming.map(([d,r]) => {
      const days = daysTo(d);
      return `<div class="row">
        ${merchant(r)}<div class="name"><b>${esc(r.n)}</b><span>${r.type} · ${shortDate(d)}</span></div>
        ${days <= 7 ? `<span class="due-label">${days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + days + ' days'}</span>` : ''}
        <b class="amount">${money(r.a)}</b>
      </div>`;
    }).join('') : emptyChart('No upcoming payments.', "navigate('Autopay')", 'Manage autopay')}
  </section>`;
}
function viewAll(to) {
  return `<button class="plain text-link" onclick="navigate('${to}')">View all ${icon('right',15)}</button>`;
}
function renderDashboard() {
  const {months, debt, emi, health} = summary();
  const cur = months[month] || {inc:0, exp:0};
  $('main').insertAdjacentHTML('beforeend', `
    ${reminders()}
    ${metrics(cur)}
    <div class="split">${historyPanel()}${spendingPanel(cur.exp)}</div>
    <div class="split">${recentTransactions()}${upcomingPayments()}</div>
    <div class="split">
      <section class="panel"><div class="panel-heading"><h2>Alerts</h2>
        <button class="plain text-link" onclick="openAlerts()">${icon('bell',17)} Details</button></div>${bullets(alerts())}</section>
      <section class="panel details">
        <button class="plain" onclick="navigate('Health')">${icon('Health')} Health score <b>${health.score} / 100</b>${icon('right',16)}</button>
        <button class="plain" onclick="navigate('Debts')">${icon('Debts')} Debt <b>${money(debt)}</b>${icon('right',16)}</button>
        <small>Monthly EMIs · ${money(emi)}</small>
      </section>
    </div>`);
}

function modal(title, content) {
  toggleNav(false);
  const dialog = $('dialog');
  dialog.innerHTML = `<div class="panel-heading"><h2 id="dialog-title">${esc(title)}</h2>
    <button class="plain" onclick="$('dialog').close()" aria-label="Close">${icon('close')}</button></div>${content}`;
  dialog.showModal();
}
function drill(index) {
  const {name, members, value} = categories()[index];
  const rows = S.tx.filter(t => members.includes(t.c) && monthOf(t) === month && t.a < 0)
    .sort((a,b) => b.d.localeCompare(a.d)).map(t => [t.d, esc(t.n), money(-t.a)]);
  modal(name + ' · ' + formatMonth(month), table(['Date','Description','Amount'], rows)
    + `<p>Total spent <b>${money(value)}</b></p>`);
}
function openAlerts() {
  modal('Alerts', reminders() + bullets(alerts()) + viewAll('Autopay'));
}
function previewNotice() {
  return preview ? '<p class="notice">This will start your own tracker without the sample records.</p>' : '';
}
function editBalance() {
  modal('Edit bank balance', `<form id="balance-form">
    <label>Current bank balance (₹)<input type="number" required step="0.01" id="balance"
      value="${preview ? '' : S.bal.toFixed(2)}" placeholder="0.00" autofocus></label>
    ${previewNotice()}<button class="go">Save balance</button></form>`);
  $('balance-form').onsubmit = e => {
    e.preventDefault();
    startPersonal();
    S.bal = num('balance');
    save();
    $('dialog').close();
    render();
  };
}

function quickAdd() {
  modal('Add transaction', `<form id="quick-form">
    <label>Type<select id="kind"><option value="-1">Expense</option><option value="1">Income</option></select></label>
    <label>Description<input id="description" required autofocus placeholder="What was this for?"></label>
    <label>Amount (₹)<input type="number" id="amount" min="0.01" step="0.01" required placeholder="0.00"></label>
    <label>Date<input type="date" id="date" required value="${ymd(new Date())}"></label>
    <label>Category<select id="category"><option value="">Auto-detect</option>
      ${[...Object.keys(RULES),'Other'].map(c => `<option>${c}</option>`).join('')}</select></label>
    ${previewNotice()}<button class="go">Add transaction</button>
  </form>`);
  $('quick-form').onsubmit = e => {
    e.preventDefault();
    const n = $('description').value.trim();
    const d = $('date').value;
    const a = num('amount') * num('kind');
    if (!n || !Finance.validDate(d)) return alert('Enter a description and valid date.');
    const c = $('category').value || (a > 0 ? 'Income' : category(n));
    startPersonal();
    S.tx.push({d, n, a, c});
    S.bal = Math.round((S.bal + a) * 100) / 100;
    month = d.slice(0,7);
    save();
    $('dialog').close();
    render();
  };
}
function openImport() {
  modal('Import statement', `<p>Choose a bank or UPI statement with a date, description, and either an amount or debit and credit columns.</p>
    <label>CSV, Excel, TXT, TSV or JSON
      <input type="file" accept=".csv,.xlsx,.xls,.txt,.json,.tsv" onchange="importFile(this.files[0]);this.value=''">
    </label>${previewNotice()}`);
}
function useMyData() {
  modal('Use my data', `<p>You're viewing a sample tracker. Choose how you want to begin.</p>
    <div class="actions">
      <button class="go" onclick="openImport()">${icon('upload')}Import statement</button>
      <button onclick="setTracker(Finance.empty())">Start with an empty tracker</button>
      <button onclick="manageData()">Restore a FinWise backup</button>
    </div>`);
}
function manageData() {
  modal('Manage data', `<p>${endpoint ? 'This tracker saves to SQLite on this device.' : 'This tracker saves in this browser.'}
    ${preview ? 'You are viewing sample data. No sample records have been saved.' : ''}</p>
    <div class="actions">
      ${preview ? '<button class="go" onclick="useMyData()">Use my data</button>' : ''}
      <button onclick="openImport()">Import statement</button>
      <button onclick="downloadBackup()">Download backup</button>
      <label class="file-label">Restore backup
        <input type="file" accept=".json" onchange="restoreBackup(this.files[0]);this.value=''"></label>
      <button onclick="sample()">Load sample data</button>
      <button class="danger" onclick="resetTracker()">Reset</button>
    </div>`);
}
function sample() {
  if (preview || confirm('Replace all tracker data with sample records? Download a backup first if you want to keep your data.')) {
    setTracker(sampleData());
  }
}
function resetTracker() {
  if (preview || confirm('Erase all tracker data, including transactions, goals, debts and scenarios?')) {
    setTracker(Finance.empty());
  }
}
