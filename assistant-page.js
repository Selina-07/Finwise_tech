// The Assistant page. Uses AI when the server has a key, else the built-in answers.
const builtInAsk = ask; // the older rule-based answers in finwise.html
const chatHistory = [];

// spending for the last 6 months: totals by category and by name
function monthlyDetail(){
  const out = {};
  const today = ymd(new Date());
  const rows = S.tx.filter(t => t.a < 0 && !Lending.kind(t) && t.d <= today);
  const months = [...new Set(rows.map(t => t.d.slice(0,7)))].sort().slice(-6);
  for (const m of months) {
    const categories = {};
    const names = {};
    for (const t of rows.filter(t => t.d.startsWith(m))) {
      categories[t.c] = (categories[t.c] || 0) - t.a;
      names[t.n] = (names[t.n] || 0) - t.a;
    }
    const top = Object.entries(names).sort((a,b) => b[1] - a[1]).slice(0, 25);
    out[m] = {categories, names: Object.fromEntries(top)};
  }
  return out;
}

// the figures the AI is allowed to use
function moneyFacts(question){
  const f = forecast();
  const total = Object.create(null);
  S.tx.filter(t => t.a < 0 && !Lending.kind(t)).forEach(t => total[t.c] = (total[t.c] || 0) - t.a);
  const amount = amountIn(question);
  return {
    today: ymd(new Date()),
    balance: S.bal,
    monthlyAverages: averages(),
    spendingByCategoryAllTime: total,
    spendingByMonth: monthlyDetail(),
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

// reads 20000, 20,000, 50k or 1 lakh
function amountIn(text){
  const m = text.toLowerCase().replace(/,/g,'').match(/(\d+(?:\.\d+)?)\s*(lakhs?|k\b)?/);
  if (!m) return 0;
  const unit = !m[2] ? 1 : m[2] === 'k' ? 1000 : 100000;
  return Number(m[1]) * unit;
}

// basic answer: the savings target is handled here, the rest by the old rules
function basicReply(question){
  const amount = amountIn(question);
  if (!/save|saving/i.test(question) || !amount) return builtInAsk();
  const left = averages().left;
  const months = Math.ceil(amount / left);
  const answer = left > 0
    ? `Put aside about ${money(Math.ceil(amount / months))} a month to reach ${money(amount)} in ${months} month(s). Your monthly surplus is about ${money(left)}.`
    : 'You have no monthly surplus yet, so reduce expenses first.';
  $('chat').innerHTML += `<p class="y">You: ${esc(question)}</p><div>${answer}</div>`;
  $('q').value = '';
}

// ask once before any data goes to Google
function aiAllowed(){
  if (localStorage.getItem('aiAllowed2') === 'yes') return true;
  const yes = confirm('AI answers send your question and money summary (balance, monthly totals, transaction, payment, loan and goal names) to Google Gemini. On the free plan Google may use it and people may review it. Allow?');
  if (yes) localStorage.setItem('aiAllowed2', 'yes');
  return yes;
}

let waiting = false;
ask = async function(){
  const input = $('q');
  const question = input.value.trim();
  if (!question || waiting) return;
  const chat = $('chat');
  const button = input.nextElementSibling;
  let answer = null;
  let problem = 'AI is switched off, you did not allow sharing.';
  if (aiAllowed()) {
    waiting = true;
    input.disabled = true;
    if (button) button.disabled = true;
    // show the question and a spinner while waiting
    chat.insertAdjacentHTML('beforeend', `<div id="thinking"><p class="y">You: ${esc(question)}</p><p><span class="spinner"></span> Thinking… this can take a minute.</p></div>`);
    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({question, facts: moneyFacts(question), history: chatHistory})
      });
      const data = await response.json();
      answer = data.answer;
      problem = data.problem || data.error || 'The AI gave no reply.';
    } catch (e) {
      problem = 'Could not reach the server.';
    }
    waiting = false;
    if ($('chat') !== chat) return; // the user left this page
    $('thinking')?.remove();
    input.disabled = false;
    if (button) button.disabled = false;
  }
  if (answer) {
    chatHistory.push('User: ' + question, 'FinWise: ' + answer);
    chat.innerHTML += `<p class="y">You: ${esc(question)}</p><div style="white-space:pre-wrap">${esc(answer)}</div><small>AI answer</small>`;
    $('q').value = '';
  } else {
    basicReply(question);
    chat.innerHTML += `<small>Basic answer. ${esc(problem)}</small>`;
  }
};
