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
      && records(s.goals, g => [g.s, g.t, g.m].every(numeric))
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
      averages: {inc, exp, left: inc - exp},
      saved: sum(state.goals.map(g => g.s)),
      target: sum(state.goals.map(g => g.t)),
      debt: sum(state.loans.map(l => l.p)),
      emi: Math.max(sum(state.loans.filter(l => !l.closed).map(l => l.e)), sum(state.rec.filter(r => r.type === 'EMI').map(r => r.a)))
    };
    report.health = health(state, report);
    return report;
  }

  function health(state, report, extra = {}) {
    const av = report.averages;
    const inc = av.inc || 1;
    const rate = (av.left - (extra.emi || 0)) / inc;
    const dti = (report.emi + (extra.emi || 0)) / inc;
    const emergency = sum(state.goals.filter(g => /emergency/i.test(g.n)).map(g => g.s));
    const cover = Math.max(0, state.bal - (extra.once || 0) + emergency) / (av.exp || 1);
    const ms = Object.values(report.months);
    const steady = ms.filter(m => m.inc > m.exp).length / (ms.length || 1);
    const clamp = x => Math.max(0, Math.min(1, x));
    const parts = [
      ['Savings rate', 30*clamp(rate/0.2), 30, `${Math.round(rate*100)}% of income saved (target 20%)`],
      ['Debt-to-income', 25*clamp((0.5-dti)/0.3), 25, `${Math.round(dti*100)}% goes to EMIs (keep under 20%)`],
      ['Emergency fund', 25*clamp(cover/6), 25, `${cover.toFixed(1)} months covered (target 6)`],
      ['Consistency', 20*steady, 20, `${Math.round(steady*100)}% of months you spent less than you earned`]
    ];
    return {score: state.tx.length ? Math.round(sum(parts.map(p => p[1]))) : 0, parts};
  }

  return {empty, validDate, validState, summarize, health};
})();

if (typeof module !== 'undefined') module.exports = Finance;
