// Settings belong to the signed-in account, separate from imported statements and backups.
function reminderPanel(settings) {
  const {configured, email, enabled, pending, failed, timeZone} = settings;
  const zone = (enabled || pending) && timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const status = !configured ? 'Unavailable' : !enabled ? (pending ? 'Verify email' : 'Off')
    : failed ? 'Delivery failed' : 'On';
  const description = configured
    ? `FinWise emails subscription renewals and outstanding personal repayments via Resend at <b>9 AM (${esc(zone)})</b> the day before they’re due. The server must be online, but you can close your browser.`
    : 'The server needs an email provider before it can send reminders. See “Subscription email reminders” in the README for setup. In-app alerts are still available.';
  const request = `<button type="button" class="${pending ? '' : 'go'}" onclick="loadEmailReminders('request')">${pending ? 'Resend code' : 'Send verification code'}</button>`;
  let controls = '';
  if (enabled) {
    controls = '<button onclick="loadEmailReminders(\'disable\')">Turn off emails</button>';
  } else if (configured && pending) {
    controls = `<form onsubmit="event.preventDefault();loadEmailReminders('verify')">
      <label for="reminder-code">Enter the 6-digit code from your inbox within 10 minutes.</label>
      <input id="reminder-code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6"
        autocomplete="one-time-code" required placeholder="000000">
      <button class="go">Verify and enable</button>${request}
      <button type="button" onclick="loadEmailReminders('disable')">Cancel</button>
    </form>`;
  } else if (configured) {
    controls = request;
  }
  return `<div class="reminder-heading"><span class="tile-icon">${icon('bell')}</span>
    <h3>Reminder emails</h3><span class="reminder-status ${enabled && configured && !failed ? 'active' : ''}">${status}</span></div>
    <p>${description}</p>
    ${configured ? `<p>Account email <b>${esc(email)}</b></p>` : ''}
    ${failed && configured && enabled ? '<p class="r">The last reminder could not be sent. Check your upcoming payments in FinWise.</p>' : ''}
    <div class="reminder-actions">${controls}</div>
    <div role="alert" class="r" id="reminder-error"></div>`;
}

async function loadEmailReminders(action) {
  const panel = $('email-reminders');
  if (!endpoint || !account) {
    panel.innerHTML = '<h3>Reminder emails</h3>Sign in through the FinWise server to enable email reminders.';
    return;
  }
  if (!action) panel.innerHTML = '<p>Loading email settings…</p>';
  const payload = {action};
  if (action === 'request') payload.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (action === 'verify') payload.code = $('reminder-code').value.trim();
  const controls = panel.querySelectorAll('button, input');
  controls.forEach(control => control.disabled = true);
  panel.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch('/api/reminders', {
      method: action ? 'POST' : 'GET',
      headers: {'X-FinWise-User': String(account.id), 'Content-Type': 'application/json'},
      body: action ? JSON.stringify(payload) : undefined
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not update reminders.');
    if (panel !== $('email-reminders')) return;
    panel.innerHTML = reminderPanel(result);
    if (action === 'request') $('reminder-code')?.focus();
  } catch (error) {
    if (panel !== $('email-reminders')) return;
    if (!action) panel.innerHTML = '<h3>Reminder emails</h3><div id="reminder-error" role="alert"></div><button onclick="loadEmailReminders()">Retry</button>';
    $('reminder-error').textContent = error.message;
  } finally {
    controls.forEach(control => control.disabled = false);
    panel.removeAttribute('aria-busy');
  }
}
