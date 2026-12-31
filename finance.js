// Shared by the dashboard API and the browser-only version of FinWise.
const Finance = (() => {
  const transfers = typeof module !== 'undefined' ? require('./lending') : Lending;
  const sum = values => values.reduce((a, b) => a + b, 0);
  const empty = () => ({tx: [], rec: [], loans: [], goals: [], bal: 0, scen: []});

  function validDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  }

  // ISO date-only strings represent calendar days. UTC arithmetic avoids DST shifts.
  const dayMs = 86400000;
  const addDays = (date, days) => new Date(Date.parse(date) + days * dayMs).toISOString().slice(0,10);
  const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / dayMs;

  function validSchedule(r) {
    if (r.intervalDays !== undefined || r.startDate !== undefined) {
      return r.type === 'Subscription' && r.intervalDays === 30 && validDate(r.startDate)
        && r.day === undefined && r.every === undefined && r.mon === undefined
        && r.startDate >= '0001-01-01' && r.startDate <= '9999-12-01';
    }
    return Number.isInteger(r.day) && r.day >= 1 && r.day <= 31 &&
      (r.every === 1 || (r.every === 12 && Number.isInteger(r.mon) && r.mon >= 1 && r.mon <= 12));
  }

  // First renewal on or after "from". The start date is the initial purchase.
  function nextPaymentDate(r, from) {
    if (r.intervalDays) {
      const cycles = Math.max(1, Math.ceil(daysBetween(r.startDate, from) / r.intervalDays));
      return addDays(r.startDate, cycles * r.intervalDays);
    }
    const d = new Date(from);
    const month = r.every === 12 ? r.mon - 1 : d.getUTCMonth();
    function inMonth(m) {
      const date = new Date(d);
      date.setUTCMonth(m + 1, 0);
      date.setUTCDate(Math.min(r.day, date.getUTCDate()));
      return date.toISOString().slice(0,10);
    }
    const due = inMonth(month);
    return due >= from ? due : inMonth(month + r.every);
  }

  function annualCost(r, today) {
    if (!r.intervalDays) return r.a * 12 / r.every;
    const end = new Date(today);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    const days = daysBetween(nextPaymentDate(r, today), end.toISOString().slice(0,10));
    return r.a * Math.max(0, Math.ceil(days / r.intervalDays));
  }

  // Keep original statement balances, optional fields and scenario data intact.
  function validState(s) {
    const numeric = Number.isFinite;
    const records = (list, check) => Array.isArray(list) &&
      list.every(item => item && typeof item.n === 'string' && check(item));
    return s && numeric(s.bal)
      && records(s.tx, t => validDate(t.d) && numeric(t.a) && typeof t.c === 'string' && transfers.valid(t, validDate))
      && records(s.rec, r => numeric(r.a) && validSchedule(r)
        && ['Subscription', 'EMI', 'Bill'].includes(r.type) && typeof r.used === 'boolean')
      && records(s.loans, l => [l.p, l.e, l.r].every(numeric)
        && (l.day === undefined || (Number.isInteger(l.day) && l.day >= 1 && l.day <= 31))
        && (l.closed === undefined || typeof l.closed === 'boolean')
        && (l.history === undefined || (Array.isArray(l.history) && l.history.every(h =>
          h && validDate(h.d) && [h.amount, h.interest, h.principal].every(numeric)))))
      && records(s.goals, g => [g.s, g.t, g.m].every(numeric)
        && (g.start === undefined || validDate(g.start))
        && (g.history === undefined || (Array.isArray(g.history) && g.history.every(h =>
          h && validDate(h.d) && numeric(h.amount)))))
      && (s.scores === undefined || (Array.isArray(s.scores) && s.scores.every(x =>
        x && /^\d{4}-\d{2}$/.test(x.m) && numeric(x.score) && Array.isArray(x.points) && x.points.every(numeric))))
      && records(s.scen, x => numeric(x.emi) && numeric(x.once));
  }

  function summarize(state, today) {
    const lending = transfers.analyze(state.tx);
    const excluded = new Set(lending.entries.map(e => e.index));
    const months = Object.create(null);
    for (const [index,t] of state.tx.entries()) {
      if (excluded.has(index)) continue;
      const m = months[t.d.slice(0, 7)] ??= {inc: 0, exp: 0, cats: Object.create(null)};
      if (t.a > 0) m.inc += t.a;
      else {
        m.exp -= t.a;
        m.cats[t.c] = (m.cats[t.c] || 0) - t.a;
      }
    }
    // Same time window as the original cash flow and scenario calculations.
    const keys = Object.keys(months).sort();
    const full = keys.filter(k => k < today.slice(0, 7)).slice(-3);
    const window = full.length ? full : keys;
    const mean = field => sum(window.map(k => months[k][field])) / (window.length || 1);
    const inc = mean('inc'), exp = mean('exp');
    const report = {
      lending,
      months,
      window,
      averages: {inc, exp, left: inc - exp},
      saved: sum(state.goals.map(g => g.s)),
      target: sum(state.goals.map(g => g.t)),
      debt: sum(state.loans.map(l => l.p)),
      emi: Math.max(sum(state.loans.filter(l => !l.closed).map(l => l.e)), sum(state.rec.filter(r => r.type === 'EMI' && !r.cancel).map(r => r.a)))
    };
    // EMIs seen in statements count too, unless Debts or Autopay already lists them
    const simple = n => n.toLowerCase().replace(/\b(emi|loan)\b/g, '').replace(/\s+/g, ' ').trim();
    const listed = new Set([...state.loans.map(l => simple(l.n)),
      ...state.rec.filter(r => r.type === 'EMI').map(r => simple(r.n))]);
    const unlisted = state.tx.filter((t, i) => !excluded.has(i) && t.a < 0 && t.c === 'EMI'
      && window.includes(t.d.slice(0, 7)) && !listed.has(simple(t.n)));
    report.emi += sum(unlisted.map(t => -t.a)) / (window.length || 1);
    report.health = health(state, report);
    return report;
  }

  // Five factors, 100 points. Each entry: [name, points, maximum, why, how to improve].
  function health(state, report, extra = {}) {
    const {inc, exp, left} = report.averages;
    const money = x => '₹' + Math.round(x).toLocaleString('en-IN');
    const clamp = x => Math.max(0, Math.min(1, x));
    const pct = x => Math.round(x * 100) + '%';
    const emi = report.emi + (extra.emi || 0);
    const surplus = left - (extra.emi || 0);
    const rate = inc ? surplus / inc : 0;
    const dti = inc ? emi / inc : 0;
    // goal savings are already inside the bank balance, so count the balance only
    const funds = Math.max(0, state.bal - (extra.once || 0));
    const cover = exp ? funds / exp : 0;
    const ms = Object.values(report.months);
    const good = ms.filter(m => m.inc > m.exp).length;
    // Non-essential spending, over the same months as the averages.
    const optional = sum(report.window.map(k => sum(['Food', 'Shopping', 'Subscriptions']
      .map(c => report.months[k].cats[c] || 0)))) / (report.window.length || 1);
    const habit = inc ? optional / inc : 0;
    const noIncome = 'No income recorded yet';
    const parts = [
      ['Savings rate', 25 * clamp(rate / 0.2), 25,
        inc ? `${pct(rate)} of income saved (target 20% or more)` : noIncome,
        inc ? `Save about ${money(0.2 * inc - surplus)} more a month` : 'Add your income transactions'],
      ['Savings consistency', ms.length ? 15 * good / ms.length : 0, 15,
        `You spent less than you earned in ${good} of ${ms.length} months`,
        'Keep each month\'s spending below that month\'s income'],
      ['Debt-to-income', inc ? 25 * clamp((0.5 - dti) / 0.3) : emi ? 0 : 25, 25,
        inc ? `${pct(dti)} of income goes to EMIs (target 20% or less)` : noIncome,
        inc ? `Bring EMIs down by about ${money(emi - 0.2 * inc)} a month, and avoid new loans` : 'Add your income transactions'],
      ['Emergency fund', 20 * clamp(cover / 6), 20,
        exp ? `${cover.toFixed(1)} months of expenses covered (target 6)` : 'No expenses recorded yet',
        exp ? `Build up ${money(6 * exp - funds)} more, for example with an "Emergency fund" goal` : 'Add your expense transactions'],
      ['Spending habits', inc ? 15 * clamp((0.5 - habit) / 0.2) : 0, 15,
        inc ? `${pct(habit)} of income goes to food, shopping and subscriptions (target 30% or less)` : noIncome,
        inc ? `Cut about ${money(optional - 0.3 * inc)} a month from food, shopping or subscriptions` : 'Add your income transactions']
    ];

    return {
      score: ms.length ? sum(parts.map(p => Math.round(p[1]))) : 0,
      parts
    };
  }

  return {empty, validDate, validState, validSchedule, addDays, nextPaymentDate, annualCost, summarize, health};
})();

if (typeof module !== 'undefined') module.exports = Finance;
