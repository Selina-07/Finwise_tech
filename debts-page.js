// The Debts page. The rules are in debt.js; save() stores changes in SQLite.
const percent = x => x === null ? '—' : Math.round(x * 100) + '%';

// Runs a change, shows any validation message, then saves and redraws.
function changeDebts(action) {
  try {
    action();
  } catch (e) {
    alert(e.message);
    return render();
  }
  save();
  render();
}
const editLoan = (i, field, value) => changeDebts(() => Debt.update(S, i, field, Number(value)));

function payEmi(i) {
  const loan = S.loans[i];
  if (!confirm(`Mark this month's EMI for ${loan.n} as paid?`)) return;
  changeDebts(() => Debt.pay(S, i, ymd(new Date())));
}

function deleteLoan(i) {
  if (!confirm(`Delete ${S.loans[i].n} and its payment history?`)) return;
  changeDebts(() => Debt.remove(S, i));
}

function addLoan() {
  try {
    Debt.add(S, {n: $('ln').value, p: num('lp'), r: num('lr'), e: num('le'), day: num('ld')});
  } catch (e) {
    return alert(e.message);
  }
  save();
  render();
}

function checkNewLoan() {
  try {
    const x = Debt.impact(summary(), num('na'), num('nr'), num('nm'));
    $('impact').innerHTML = table(['', 'Result'], [
      ['New EMI', money(x.emi)],
      ['Total interest', money(x.interest)],
      ['Disposable income a month, now', money(x.before)],
      ['Disposable income a month, with this loan', `<span class="${x.after < 0 ? 'r' : 'g'}">${money(x.after)}</span>`],
      ['Income going to EMIs', percent(x.emiToIncome)]
    ]) + (summary().averages.inc ? '' : '<p class="notice">Add your income transactions to get a meaningful result.</p>');
  } catch (e) {
    $('impact').innerHTML = `<p class="r">${esc(e.message)}</p>`;
  }
}

PAGES.Debts = () => {
  const missing = S.loans.filter(l => !l.closed && !(l.p > 0));
  if (missing.length) {
    $('main').innerHTML += card('Complete your loan details',
      `<p class="notice">Enter the outstanding amount and interest rate for: ${missing.map(l => esc(l.n)).join(', ')}. Until then the debt total is too low.</p>`);
  }
  const x = Math.max(0, Number(S.extra) || 0);
  const report = Debt.analyze(S, summary(), x);
  const today = new Date();
  const month = ymd(today).slice(0, 7);
  const input = (i, field, value, label) => `<input type="number" min="0" step="any" style="width:105px"
    aria-label="${label} for ${esc(S.loans[i].n)}" value="${value}" onchange="editLoan(${i},'${field}',this.value)">`;
  const status = (l, i) => {
    if (l.closed) return '<span class="g">Closed</span>';
    if (Debt.paidIn(l, month)) return '<span class="g">Paid</span>';
    if (!l.p) return '<span class="y">Enter balance</span>';
    const late = l.day && today.getDate() > l.day;
    return `${late ? '<span class="r">Due date passed</span> ' : ''}<button onclick="payEmi(${i})">Mark paid</button>`;
  };
  const loans = S.loans.map((l, i) => {
    const left = report.loans[i];
    return [esc(l.n), input(i, 'p', l.p, 'Outstanding'), input(i, 'r', l.r, 'Rate'), input(i, 'e', l.e, 'EMI'),
      input(i, 'day', l.day ?? '', 'Due day'), status(l, i),
      left.months ? `${left.months} months<br><small>${money(left.interest)} interest</small>` : '—',
      `<button onclick="deleteLoan(${i})">Delete</button>`];
  });
  const history = S.loans.flatMap(l => (l.history || []).map(h => ({...h, n: l.n})))
    .sort((a, b) => b.d.localeCompare(a.d)).slice(0, 12);
  const base = report.strategies[0].interest;
  const plans = report.strategies.map(s => [s.name, s.months ?? 'Never', s.interest === null ? '—' : money(s.interest),
    s.interest === null || base === null ? '—' : money(Math.max(0, base - s.interest))]);

  $('main').innerHTML +=
    `<div class="grid">${stat('Total outstanding', money(report.outstanding), '')}${stat('Monthly EMIs', money(report.monthlyEmi), '')}${
      stat('Interest this month', money(report.interestThisMonth), 'y')}${
      stat('Income going to EMIs', percent(report.emiToIncome), report.emiToIncome > 0.4 ? 'r' : 'g')}</div>`
    + card('Loans', loans.length ? table(['Loan', 'Outstanding (₹)', 'Rate %', 'EMI (₹)', 'Due day', 'This month', 'Payoff', ''], loans) : '<p>No loans yet. Add one below.</p>')
    + card('Add loan', field('ln', 'Name', 'text') + field('lp', 'Outstanding') + field('lr', 'Yearly rate %') + field('le', 'EMI') + field('ld', 'Due day (1-31)') + '<button class="go" onclick="addLoan()">Add loan</button>')
    + card('Repayment strategies', `Extra payment a month: <input type="number" min="0" value="${x}" aria-label="Extra payment a month" onchange="S.extra=this.value;save();render()">`
      + table(['Strategy', 'Months', 'Total interest', 'Interest saved'], plans))
    + card('Can you take another loan?', field('na', 'Loan amount') + field('nr', 'Yearly rate %') + field('nm', 'Months') + '<button class="go" onclick="checkNewLoan()">Check</button><div id="impact"></div>')
    + card('Payment history', history.length ? table(['Date', 'Loan', 'Paid', 'Interest', 'Principal'],
      history.map(h => [niceDay(h.d), esc(h.n), money(h.amount), money(h.interest), money(h.principal)])) : '<p>Payments you mark as paid appear here.</p>');
};
