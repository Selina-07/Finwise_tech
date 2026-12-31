// The Assistant page. Uses AI when the server has a key, else the built-in answers.
const builtInAsk = ask; // the older rule-based answers in finwise.html
const chatHistory = [];

// the figures the AI is allowed to use
function moneyFacts(question){
  const f = forecast();
  const total = Object.create(null);
  S.tx.filter(t => t.a < 0 && !Lending.kind(t)).forEach(t => total[t.c] = (total[t.c] || 0) - t.a);
  const amount = Number((question.replace(/,/g,'').match(/\d+/) || [0])[0]);
  return {
    today: ymd(new Date()),
    balance: S.bal,
    monthlyAverages: averages(),
    spendingByCategoryAllTime: total,
    payments: S.rec.filter(r => !r.cancel).map(r => ({name: r.n, amount: r.a, type: r.type, nextDue: ymd(nextDue(r))})),
    loans: S.loans.map(l => ({name: l.n, outstanding: l.p, rate: l.r, emi: l.e})),
    goals: S.goals.map(g => ({name: g.n, saved: g.s, target: g.t})),
    lowestBalanceNext90Days: f.low,
    lowestOn: f.lowDate,
    healthScore: health().score,
    // worked out here so the AI does not have to calculate it
    ifSpentToday: amount ? {amount, lowestBalance: forecast({once: amount}).low} : null
  };
}

ask = async function(){
  const input = $('q');
  const question = input.value.trim();
  if (!question) return;
  let answer = null;
  input.disabled = true;
  try {
    const response = await fetch('/api/assistant', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({question, facts: moneyFacts(question), history: chatHistory})
    });
    if (response.ok) answer = (await response.json()).answer;
  } catch (e) {
    answer = null; // offline: use built-in answers
  }
  input.disabled = false;
  if (!answer) return builtInAsk();
  chatHistory.push('User: ' + question, 'FinWise: ' + answer);
  $('chat').innerHTML += `<p class="y">You: ${esc(question)}</p><div style="white-space:pre-wrap">${esc(answer)}</div>`;
  input.value = '';
};
