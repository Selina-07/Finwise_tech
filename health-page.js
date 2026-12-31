// The Health page. Scoring is in finance.js, so the server and dashboard agree.
function financialRisks() {
  const {months, emi} = summary();
  const {inc, exp} = averages();
  const out = [];
  const f = forecast();
  if (f.short) out.push(`Cash shortage expected on ${f.short}`);
  const emergency = sum(S.goals.filter(g => /emergency/i.test(g.n)).map(g => g.s));
  if (exp && (Math.max(0, S.bal) + emergency) / exp < 3) out.push('Emergency money would last less than 3 months');
  if (inc && emi / inc > 0.4) out.push('More than 40% of your income goes to EMIs');
  const last = months[Object.keys(months).sort().pop()];
  if (last && last.exp > last.inc) out.push('In your latest month you spent more than you earned');
  const unused = S.rec.filter(r => !r.used && !r.cancel).length;
  if (unused) out.push(`${unused} subscription or payment marked as unused is still active`);
  return out;
}

// One saved score per month; saving again in the same month replaces it.
function saveScore() {
  const h = health();
  const m = ymd(new Date()).slice(0, 7);
  S.scores = [...(S.scores || []).filter(x => x.m !== m),
    {m, score: h.score, points: h.parts.map(p => Math.round(p[1]))}].sort((a, b) => a.m.localeCompare(b.m));
  save();
  render();
}

PAGES.Health = () => {
  if (!Object.keys(monthly()).length) {
    $('main').innerHTML += card('Financial health', '<p>Add or import transactions to get your score.</p>');
    return;
  }
  const h = health();
  const [label, colour] = h.score >= 70 ? ['Strong', 'g'] : h.score >= 40 ? ['Fair', 'y'] : ['At risk', 'r'];
  const weak = h.parts.filter(p => Math.round(p[1]) < p[2]).sort((a, b) => (b[2] - b[1]) - (a[2] - a[1]));
  const history = S.scores || [];
  const rows = history.map((x, i) => {
    const change = i ? x.score - history[i - 1].score : null;
    return [formatMonth(x.m), x.score + ' / 100', change === null ? '—'
      : `<span class="${change < 0 ? 'r' : 'g'}">${change > 0 ? '+' : ''}${change}</span>`];
  }).reverse();

  $('main').innerHTML +=
    `<div class="grid">${stat('Your score', h.score + ' / 100', colour)}${stat('Rating', label, colour)}</div>`
    + card('What affects your score', table(['Factor', 'Points', 'Why'], h.parts.map(p => [p[0], Math.round(p[1]) + ' / ' + p[2], p[3]])))
    + card('Risks right now', bullets(financialRisks()))
    + card('How to improve', bullets(weak.map(p => `<b>${p[0]}</b> (up to +${Math.round(p[2] - p[1])} points): ${p[4]}`)))
    + card('Score history', (rows.length ? table(['Month', 'Score', 'Change'], rows) : '<p>No scores saved yet.</p>')
      + '<button class="go" onclick="saveScore()">Save this month\'s score</button>')
    + '<p><small>A guide based on simple rules, not financial advice.</small></p>';
};
