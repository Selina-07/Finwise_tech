// Shared by the dashboard API and the browser-only version of FinWise.
const Finance = (() => {
  const sum = values => values.reduce((a, b) => a + b, 0);
  const empty = () => ({tx: [], rec: [], loans: [], goals: [], bal: 0, scen: []});

  function validDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  }

  // Keep original statement balances, optional fields and scenario data intact.
  function validState(s) {
    const numeric = Number.isFinite;
    const records = (list, check) => Array.isArray(list) &&
      list.every(item => item && typeof item.n === 'string' && check(item));
    return s && numeric(s.bal)
      && records(s.tx, t => validDate(t.d) && numeric(t.a) && typeof t.c === 'string')
      && records(s.rec, r => numeric(r.a) && numeric(r.day) && [1, 12].includes(r.every)
        && numeric(r.mon) && ['Subscription', 'EMI', 'Bill'].includes(r.type) && typeof r.used === 'boolean')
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
    const months = Object.create(null);
    for (const t of state.tx) {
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
      months,
      window,
      averages: {inc, exp, left: inc - exp},
      saved: sum(state.goals.map(g => g.s)),
      target: sum(state.goals.map(g => g.t)),
      debt: sum(state.loans.map(l => l.p)),
      emi: Math.max(sum(state.loans.filter(l => !l.closed).map(l => l.e)), sum(state.rec.filter(r => r.type === 'EMI').map(r => r.a)))
    };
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
    const funds = Math.max(0, state.bal - (extra.once || 0)
      + sum(state.goals.filter(g => /emergency/i.test(g.n)).map(g => g.s)));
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
    const points = parts.map(p => Math.round(p[1]));
    console.log("ROUNDED POINTS:", points);
    console.log("FINAL SCORE:", sum(points));
    return {
    score: state.tx.length ? sum(points) : 0,
    parts
    };
  }

  return {empty, validDate, validState, summarize, health};
})();

if (typeof module !== 'undefined') module.exports = Finance;
