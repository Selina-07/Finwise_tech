// Keep edits on the source row so corrections survive rescans and backups.
function transferHistoryRow(e, today) {
  const tx = S.tx[e.index];
  const notes = Lending.details(tx).map(esc).join(' · ');
  const due = e.due && e.remaining ? `<small class="${e.due < today ? 'r' : ''}">${e.due < today ? 'Overdue' : 'Due'} ${paymentDate(e.due)}</small>` : '';
  const allocations = e.matches.map(m => `<small>${money(m.amount)} against ${paymentDate(m.date)}</small>`).join('');
  const balance = Lending.principal(e.kind) ? `<small>${money(e.remaining)} left</small>`
    : e.unmatched ? `<small class="r">${money(e.unmatched)} unmatched</small>` : '';
  return `<div class="ap-row transfer-row">
    <div><b>${e.kind === 'Review' ? 'Conflicting keywords' : e.kind} · ${paymentDate(e.date)}</b>
      <small>${esc(tx.n)}${notes ? ' · ' + notes : ''}</small>${due}${allocations}</div>
    <div class="ap-cost"><b>${money(e.amount)}</b>${balance}</div>
    <span class="reminder-status ${e.review ? 'review' : e.remaining ? '' : 'active'}">${e.status}</span>
    <button onclick="transferEditor(${e.index})" aria-label="Edit transfer for ${esc(e.person || tx.n)}">${icon('edit',16)}</button>
  </div>`;
}

PAGES['Borrowed & Lent'] = () => {
  const {receive, pay, net, entries} = summary().lending;
  const today = ymd(new Date());
  const groups = new Map();
  for (const entry of entries) {
    const key = Lending.normalize(entry.person);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  const review = entries.filter(e => e.review).length;
  const metric = (title, amount, caption) => `<div><span>${title}</span><strong>${money(amount)}</strong><small>${caption}</small></div>`;
  const people = [...groups.values()].map(history => {
    const open = history.filter(e => e.remaining);
    const due = open.map(e => e.due).filter(Boolean).sort()[0];
    const person = history[0].person;
    const totals = ['Lent','Borrowed'].map((type, i) => {
      const items = open.filter(e => e.kind === type);
      if (!items.length) return '';
      return `<span class="${i ? 'r' : 'g'}">${i ? 'Pay' : 'Receive'} ${money(sum(items.map(e => e.remaining)))}</span>`;
    }).join('');
    const needsReview = history.some(e => e.review);
    const action = type => {
      const first = open.find(e => e.kind === type);
      if (!first || !person) return '';
      return `<button onclick="transferEditor(-1,${first.index})">${icon('plus',16)}${type === 'Lent' ? 'Record recovery' : 'Record repayment'}</button>`;
    };
    return `<details class="transfer-person" ${needsReview || groups.size === 1 ? 'open' : ''}>
      <summary><b>${esc(person || 'Unknown person')}</b>
        ${totals || (needsReview ? '' : '<span class="g">Settled</span>')}
        ${needsReview ? '<span class="reminder-status review">Needs review</span>' : ''}
        ${due ? `<small class="${due < today ? 'r' : ''}">${due < today ? 'Overdue' : 'Due'} ${paymentDate(due)}</small>` : ''}
      </summary>
      ${history.reverse().map(e => transferHistoryRow(e,today)).join('')}
      ${action('Lent')}${action('Borrowed')}
    </details>`;
  });
  $('main').insertAdjacentHTML('beforeend', `
    <div class="ap-summary panel">
      ${metric('Money to receive',receive,'Outstanding loans to others')}
      ${metric('Money to pay',pay,'Outstanding borrowings')}
      ${metric('Net outstanding',net,'To receive minus to pay')}
    </div>
    <div class="ap-layout">
      <section class="panel">
        <div class="panel-heading"><h2>People &amp; history</h2>
          <button class="go" onclick="transferEditor()">${icon('plus',17)}Add transfer</button>
        </div>
        <p class="ap-hint">Repayments apply to the oldest open loan for that person and direction.</p>
        ${review ? `<p class="notice">${review} to review. Check missing names, conflicting notes or amounts without a matching loan.</p>` : ''}
        ${people.join('') || `<div class="ap-empty"><span class="tile-icon">${icon('Borrowed & Lent',24)}</span>
          <h3>No personal transfers yet</h3><span>Import a statement or add a transfer above.</span></div>`}
      </section>
      <div class="ap-settings">
        <section class="card"><h3>Statement notes</h3>
          <p class="ap-hint"><b>Lend</b> marks money you lent (debit) or borrowed (credit).</p>
          <p class="ap-hint"><b>Repay</b> marks money you repaid (debit) or recovered (credit).</p>
          <p class="ap-hint">Edit a transfer to set a due date or correct its name. For missing entries, choose a transfer type under Category in Transactions.</p>
          ${viewTransferTransactions()}
        </section>
        <section class="card email-reminders" id="email-reminders" aria-label="Email reminders"></section>
      </div>
    </div>`);
  loadEmailReminders();
};

function viewTransferTransactions() {
  return `<button class="plain text-link" onclick="navigate('Transactions')">View transactions ${icon('right',16)}</button>`;
}

function transferTypes(t) {
  return Lending.kinds.filter(k => !t || Lending.debit(k) === (t.a < 0));
}

function transferEditor(index = -1, source = -1, selectedType) {
  const t = S.tx[index];
  const original = S.tx[source];
  const type = t ? (selectedType || Lending.kind(t) || 'Regular')
    : original ? (Lending.kind(original) === 'Lent' ? 'Recovered' : 'Repaid') : 'Lent';
  const who = t || original ? Lending.person(t || original) : '';
  const options = transferTypes(t);
  if (t) options.push('Regular', 'Automatic');
  const names = [...new Set(summary().lending.entries.map(e => e.person).filter(Boolean))];
  modal(t ? 'Classify transaction' : 'Add transfer', `
    ${t ? `<p class="transfer-source">${esc([t.n,...Lending.details(t)].join(' · '))}<br>${paymentDate(t.d)} · ${money(t.a)}</p>` : ''}
    <form id="transfer-form">
      <label>Type<select id="transfer-kind" required>
        ${type === 'Review' ? '<option value="" selected disabled>Choose a type</option>' : ''}
        ${options.map(k => `<option value="${k}" ${k === type ? 'selected' : ''}>${k === 'Regular' ? 'Regular income or expense' : k === 'Automatic' ? 'Reset to keyword detection' : k}</option>`).join('')}
      </select></label>
      <label id="person-field">Person<input id="transfer-person" list="people" value="${esc(who)}" placeholder="Name or unique alias"></label>
      <datalist id="people">${names.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      ${t ? '' : `<div class="ap-pair"><label>Amount (₹)<input id="transfer-amount" type="number" min="0.01" step="0.01" required></label>
        <label>Transaction date<input id="transfer-date" type="date" value="${ymd(new Date())}" required></label></div>
        <label>Note (optional)<input id="transfer-note"></label>`}
      <label id="due-field">Repayment due (optional)<input id="transfer-due" type="date" min="${t?.d || ymd(new Date())}" value="${t?.transfer?.due || ''}">
        <small>With email reminders on, you’ll get a reminder the day before for the amount still outstanding.</small></label>
      <small>${t ? 'Changing the classification leaves your bank balance unchanged.' : 'This records a bank movement. For payments already imported, edit the transaction instead.'}</small>
      <button class="go">${t ? 'Save changes' : 'Save transfer'}</button>
    </form>`);
  const kind = $('transfer-kind'), person = $('transfer-person'), due = $('transfer-due');
  function sync() {
    person.required = Lending.kinds.includes(kind.value);
    $('person-field').hidden = !person.required;
    due.disabled = !Lending.principal(kind.value);
    $('due-field').hidden = due.disabled;
    due.min = t ? t.d : $('transfer-date').value;
  }
  kind.onchange = sync;
  if (!t) $('transfer-date').onchange = sync;
  sync();
  $('transfer-form').onsubmit = event => {
    event.preventDefault();
    const date = t ? t.d : $('transfer-date').value;
    const choice = kind.value;
    const transfer = {kind:choice};
    if (Lending.kinds.includes(choice)) {
      transfer.person = person.value.trim();
      if (!transfer.person) return alert('Enter a person or unique alias.');
      if (Lending.principal(choice) && due.value) transfer.due = due.value;
    }
    if (t && choice === 'Automatic') {
      delete t.transfer;
    } else {
      const amount = t ? t.a : num('transfer-amount') * (Lending.debit(choice) ? -1 : 1);
      const record = t || {n:transfer.person, d:date, a:amount, c:'Other', note:$('transfer-note').value, manualTransfer:true};
      if (!Finance.validDate(date) || date > ymd(new Date()) || !amount || !Lending.valid({...record,transfer}, Finance.validDate)) {
        return alert('Check the type, amount and dates. Repayment cannot be due before the transaction.');
      }
      if (!t) {
        const duplicate = S.tx.some(x => x.d === date && x.a === amount && Lending.kind(x) === choice &&
          Lending.normalize(Lending.person(x)) === Lending.normalize(transfer.person));
        if (duplicate && !confirm('A matching transfer already exists. Record a second payment?')) return;
        S.tx.push(record);
        S.bal = Math.round((S.bal + amount)*100)/100;
      }
      record.transfer = transfer;
    }
    save();
    $('dialog').close();
    render();
  };
}
