// The Goals page. The rules are in goals.js; save() stores changes in SQLite.
function changeGoals(action) {
  try {
    action();
  } catch (e) {
    return alert(e.message);
  }
  save();
  render();
}

const addGoal = () => changeGoals(() => Goals.add(S,
  {n: $('gn').value, t: num('gt'), s: num('gs'), m: num('gm') || 12}, ymd(new Date())));
const addSaving = i => changeGoals(() => Goals.deposit(S, i, num('dep' + i), ymd(new Date())));
const useTimeline = (i, months) => changeGoals(() => Goals.setMonths(S, i, months, ymd(new Date())));

function deleteGoal(i) {
  if (!confirm(`Delete ${S.goals[i].n} and its history?`)) return;
  changeGoals(() => S.goals.splice(i, 1));
}

PAGES.Goals = () => {
  const report = Goals.analyze(S, averages().left, ymd(new Date()));
  const rows = report.goals.map(g => {
    const colour = ['Realistic', 'Achieved'].includes(g.verdict) ? 'g' : g.verdict === 'Clashes with other goals' ? 'y' : 'r';
    const suggestion = g.suggestedMonths
      ? `${g.suggestedMonths} months <button onclick="useTimeline(${g.index},${g.suggestedMonths})">Use this</button>`
      : ['Realistic', 'Achieved'].includes(g.verdict) ? '—' : 'Free up some monthly surplus first';
    return [esc(g.name), `${money(g.saved)} of ${money(g.target)}<br><small>${g.progress}% done</small>`,
      g.gap ? `${money(g.monthly)}<br><small>for ${g.monthsLeft} months</small>` : '—',
      `<span class="${colour}">${g.verdict}</span>`, suggestion,
      `<input id="dep${g.index}" type="number" step="any" placeholder="Amount" aria-label="Amount for ${esc(g.name)}" style="width:105px"><button onclick="addSaving(${g.index})">Add</button>`,
      `<button onclick="deleteGoal(${g.index})">Delete</button>`];
  });
  const history = S.goals.flatMap(g => (g.history || []).map(h => ({...h, n: g.n})))
    .reverse().sort((a, b) => b.d.localeCompare(a.d)).slice(0, 12);

  const saved = sum(S.goals.map(g => g.s));
  if (saved > S.bal) $('main').innerHTML += card('Check your goals',
    `<p class="notice">Your goals show ${money(saved)} saved, but your bank balance is ${money(S.bal)}. Update them if that money is not kept elsewhere.</p>`);

  $('main').innerHTML +=
    `<div class="grid">${stat('Monthly surplus', money(report.surplus), report.surplus > 0 ? 'g' : 'r')}${
      stat('Needed for all goals a month', money(report.neededMonthly), report.neededMonthly > report.surplus ? 'r' : 'g')}</div>`
    + card('Savings goals', rows.length ? table(['Goal', 'Saved', 'Needed a month', 'Verdict', 'Suggested timeline', 'Add savings', ''], rows)
      + '<p><small>Use a minus amount to take money out. Adding savings does not change your bank balance.</small></p>' : '<p>No goals yet. Add one below.</p>')
    + card('New goal', field('gn', 'Goal name', 'text') + field('gt', 'Target') + field('gs', 'Saved so far') + field('gm', 'Months') + '<button class="go" onclick="addGoal()">Add goal</button>')
    + card('Savings history', history.length ? table(['Date', 'Goal', 'Amount'], history.map(h => [niceDay(h.d), esc(h.n), money(h.amount)])) : '<p>Money you add to a goal appears here.</p>');
};
