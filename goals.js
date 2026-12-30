// Savings goal rules, shared by the server (require) and the browser (<script>).
const Goals = (() => {
  const round = x => Math.round(x * 100) / 100;
  const monthNumber = d => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  const monthsLeft = (goal, today) =>
    Math.max(0, goal.m - (goal.start ? monthNumber(today) - monthNumber(goal.start) : 0));

  function add(state, input, today) {
    const goal = {n: String(input.n).trim(), t: input.t, s: input.s || 0, m: input.m, start: today};
    if (!goal.n) throw new Error('Enter a goal name');
    if (state.goals.some(g => g.n.toLowerCase() === goal.n.toLowerCase())) throw new Error('A goal with this name already exists');
    if (!(goal.t > 0)) throw new Error('Target must be more than 0');
    if (!(goal.s >= 0)) throw new Error('Saved amount cannot be negative');
    if (!(Number.isInteger(goal.m) && goal.m >= 1 && goal.m <= 600)) throw new Error('Months must be a whole number from 1 to 600');
    state.goals.push(goal);
    return goal;
  }

  // A negative amount records money taken out of the goal.
  function deposit(state, index, amount, date) {
    const goal = state.goals[index];
    if (!Number.isFinite(amount) || !amount) throw new Error('Enter an amount');
    if (goal.s + amount < 0) throw new Error('You cannot take out more than you have saved');
    goal.start ??= date;
    goal.s = round(goal.s + amount);
    (goal.history ??= []).push({d: date, amount});
  }

  function setMonths(state, index, months, today) {
    if (!(Number.isInteger(months) && months >= 1 && months <= 600)) throw new Error('Months must be a whole number from 1 to 600');
    Object.assign(state.goals[index], {m: months, start: today});
  }

  // All goals share one monthly surplus. The nearest deadline gets it first.
  function analyze(state, surplus, today) {
    let free = Math.max(0, surplus);
    const list = state.goals.map((g, index) => ({index, name: g.n, target: g.t, saved: g.s,
      gap: round(Math.max(0, g.t - g.s)), monthsLeft: monthsLeft(g, today)}))
      .sort((a, b) => a.monthsLeft - b.monthsLeft);
    for (const g of list) {
      g.progress = g.target ? Math.min(100, Math.round(100 * g.saved / g.target)) : 0;
      g.monthly = round(g.gap / Math.max(1, g.monthsLeft));
      g.suggestedMonths = null;
      if (!g.gap) { g.verdict = 'Achieved'; continue; }
      const fits = g.monthsLeft > 0 && g.monthly <= free;
      if (fits) {
        g.verdict = 'Realistic';
        free -= g.monthly;
        continue;
      }
      g.verdict = !g.monthsLeft ? 'Deadline passed' : surplus <= 0 ? 'No surplus yet'
        : g.monthly <= surplus ? 'Clashes with other goals' : 'Not realistic';
      // Suggest a pace that uses 80% of what the earlier goals leave free.
      if (free > 0) {
        g.suggestedMonths = Math.max(g.monthsLeft + 1, Math.ceil(g.gap / (free * 0.8)));
        free -= g.gap / g.suggestedMonths;
      }
    }
    return {surplus: round(surplus), neededMonthly: round(list.reduce((a, g) => a + g.monthly, 0)),
      goals: list.sort((a, b) => a.index - b.index)};
  }

  return {monthsLeft, add, deposit, setMonths, analyze};
})();

if (typeof module !== 'undefined') module.exports = Goals;
