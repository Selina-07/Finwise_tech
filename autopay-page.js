function renderAutopay() {
  const list = S.rec.map((r,i) => ({r,i,due:nextDue(r)}))
    .sort((a,b) => Number(!!a.r.cancel) - Number(!!b.r.cancel) || a.due - b.due);
  const active = list.filter(x => !x.r.cancel);
  const today = ymd(new Date());
  const monthlyCost = sum(active.map(({r}) => Finance.annualCost(r, today))) / 12;
  const annualSubs = sum(active.filter(({r}) => r.type === 'Subscription').map(({r}) => Finance.annualCost(r, today)));
  const soon = active.filter(x => daysTo(x.due) < 7);
  const metric = (title,value,note) => `<div><span>${title}</span><strong>${money(value)}</strong><small>${note}</small></div>`;
  $('main').insertAdjacentHTML('beforeend', `
    <div class="ap-summary panel">
      ${metric('Monthly average', monthlyCost, 'All active payments')}
      ${metric('Next 7 days', sum(soon.map(x => x.r.a)), soon.length + ' due')}
      ${metric('Subscriptions', annualSubs, 'Next 12 months')}
    </div>
    <div class="ap-layout">
      <section class="panel">
        <div class="panel-heading"><h2>Payment schedule</h2><span class="reminder-status">${active.length} active</span></div>
        <p class="ap-hint">Add payments manually. Statement imports leave this schedule unchanged.</p>
        ${list.map(paymentRow).join('') || `<div class="ap-empty">
          <span class="tile-icon">${icon('calendar',24)}</span>
          <h3>No payments scheduled</h3>
          <span>Track your first subscription, bill or EMI.</span>
          <button class="go" onclick="paymentEditor()">${icon('plus',17)}Add payment</button>
        </div>`}
      </section>
      <div class="ap-settings">
        <section class="card email-reminders" id="email-reminders" aria-label="Email reminders"></section>
        <section class="panel"><div class="reminder-heading"><span class="tile-icon">${icon('calendar')}</span><h3>Browser reminders</h3></div>
          <p class="ap-hint">Get a notification one day before a payment is due while FinWise is open.</p>
          <button onclick="enableBrowserReminders()">Enable browser reminders</button>
        </section>
      </div>
    </div>`);
  loadEmailReminders();
}

const paymentDate = date => new Date(date + 'T00:00:00').toLocaleDateString('en-GB',
  {day:'numeric',month:'short',year:'numeric'});

function paymentRow({r,i,due}) {
  const days = daysTo(due);
  const date = paymentDate(ymd(due));
  const label = r.cancel ? 'Cancelled' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : date;
  const frequency = r.intervalDays ? 'Every 30 days' : r.every === 1 ? 'Monthly' : 'Yearly';
  const glyph = {Subscription:'Autopay', Bill:'wallet', EMI:'Debts'}[r.type];
  return `<div class="ap-row">
    <span class="tile-icon ${r.type}">${icon(glyph)}</span>
    <div><b>${esc(r.n)}</b><small>${r.type} · ${frequency}${!r.used ? ' · Unused' : ''}</small></div>
    <div class="ap-cost"><b>${money(r.a)}</b><small class="${!r.cancel && days < 7 ? 'ap-soon' : ''}">${label}</small></div>
    <button aria-label="Edit ${esc(r.n)}" onclick="paymentEditor(${i})">${icon('edit',16)}</button>
  </div>`;
}

function paymentEditor(index = -1) {
  const current = S.rec[index];
  const r = current || {n:'', a:'', type:'Subscription', intervalDays:30, startDate:ymd(new Date())};
  const months = Array.from({length:12}, (_,i) => new Date(2026,i,1).toLocaleString('en',{month:'long'}));
  const option = (value,label,selected) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${label}</option>`;
  modal(current ? 'Edit payment' : 'Add payment', `
    <p>Track a due date and reminders. FinWise won’t move money.</p>
    <form id="payment-form">
      <label>Payment name<input id="rn" required autofocus placeholder="e.g. Hotstar" value="${esc(r.n)}"></label>
      <div class="ap-pair">
        <label>Amount (₹)<input id="ra" type="number" min="0.01" step="0.01" required value="${r.a}"></label>
        <label>Type<select id="rt">${['Subscription','Bill','EMI'].map(t => option(t,t,r.type)).join('')}</select></label>
        <label>Frequency<select id="re">
          <option id="ap-cycle" value="30" ${r.intervalDays ? 'selected' : ''}>Every 30 days</option>
          ${option(1,'Monthly (fixed day)',r.every)}${option(12,'Yearly',r.every)}</select></label>
        <div id="ap-start"><label>Start date<input id="rs" type="date" required min="0001-01-01" max="9999-12-01" value="${r.startDate || ''}"></label></div>
        <div id="ap-day"><label>Due day<input id="rd" type="number" min="1" max="31" placeholder="1–31" required value="${r.day || ''}"></label></div>
      </div>
      <div id="ap-month"><label>Renewal month<select id="rm">
        ${months.map((m,i) => option(i+1,m,r.mon)).join('')}</select></label></div>
      <small id="ap-month-hint">For shorter months, the last day of the month is used.</small>
      <div id="ap-preview" role="status"></div>
      ${current ? `<label class="ap-check"><input type="checkbox" id="ap-used" ${r.used ? 'checked' : ''}>Currently in use</label>
        ${r.cancel ? '<label class="ap-check"><input type="checkbox" id="ap-restore">Reactivate this payment</label>' : ''}` : ''}
      <button class="go">${current ? 'Save changes' : 'Add payment'}</button>
      ${current ? '<button type="button" class="r" id="ap-delete">Delete payment</button>' : ''}
    </form>`);
  function preview() {
    const schedule = {type:'Subscription', intervalDays:30, startDate:$('rs').value};
    const box = $('ap-preview');
    if (!Finance.validSchedule(schedule)) {
      box.innerHTML = 'Enter the date you first paid to see your renewal and reminder dates.';
      return;
    }
    const today = ymd(new Date());
    const due = Finance.nextPaymentDate(schedule, today);
    const upcoming = due === today ? Finance.addDays(due, schedule.intervalDays) : due;
    const reminder = Finance.addDays(upcoming, -1);
    box.innerHTML = `<span>Next renewal <b>${due === today ? 'Today' : paymentDate(due)}</b></span>
      <span>Next reminder <b>${paymentDate(reminder)}</b></span>
      <small>${due === today ? 'The next reminder is for the ' + paymentDate(upcoming) + ' renewal.' : 'Reminders are scheduled one day before renewal.'} Enable subscription emails for inbox delivery.</small>`;
  }
  function updateFields() {
    const subscription = $('rt').value === 'Subscription';
    $('ap-cycle').hidden = $('ap-cycle').disabled = !subscription;
    const cycle = subscription && num('re') === 30;
    $('ap-start').hidden = $('rs').disabled = $('ap-preview').hidden = !cycle;
    $('ap-day').hidden = $('rd').disabled = $('ap-month-hint').hidden = cycle;
    $('ap-month').hidden = num('re') !== 12;
    if (cycle) preview();
  }
  $('rt').onchange = () => {
    if (num('re') !== 12) $('re').value = $('rt').value === 'Subscription' ? '30' : '1';
    updateFields();
  };
  $('re').onchange = updateFields;
  $('rs').oninput = preview;
  updateFields();
  function finish() {
    save();
    $('dialog').close();
    render();
  }
  $('payment-form').onsubmit = event => {
    event.preventDefault();
    const n = $('rn').value.trim(), a = num('ra'), every = num('re');
    if (!n || !Number.isFinite(a) || a <= 0) return alert('Enter a name and a positive amount.');
    const schedule = every === 30 ? {intervalDays:30, startDate:$('rs').value}
      : {every, day:num('rd'), mon:every === 12 ? num('rm') : 1};
    const payment = {n, a, type:$('rt').value, ...schedule, used:current ? $('ap-used').checked : true};
    if (!Finance.validSchedule(payment)) return alert('Enter a valid payment schedule.');
    if (current) {
      if (current.cancel && $('ap-restore').checked) current.cancel = false;
      // Clear the previous schedule when switching between dates and calendar days.
      for (const key of ['intervalDays','startDate','every','day','mon']) delete current[key];
      Object.assign(current, payment);
    } else S.rec.push(payment);
    finish();
    notify();
  };
  if (current) $('ap-delete').onclick = () => {
    if (!confirm('Remove ' + r.n + ' from Autopay? This only removes tracking in FinWise.')) return;
    S.rec.splice(index,1);
    finish();
  };
}
