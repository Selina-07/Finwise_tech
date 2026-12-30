// A real saved empty tracker is different from a first visit with no data.
const endpoint = document.querySelector('meta[name="finwise-api"]')?.content;
let S = Finance.empty();
let account = null;
let report;
let revision = 0;
let pending = Promise.resolve();
let generation = 0;
let dirty = false;
let conflict = false;

const summary = () => report ??= Finance.summarize(S, ymd(new Date()));
const monthly = () => summary().months;
const averages = () => summary().averages;
const health = extra => extra ? Finance.health(S, summary(), extra) : summary().health;

async function dashboardRequest(options) {
  const response = await fetch(endpoint + '?today=' + ymd(new Date()), options);
  if (response.status === 401 && !options) location.replace('/login');
  if (response.status === 409 || response.status === 401) conflict = true;
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

function showStorageError(message) {
  $('storage-error').hidden = !message;
  $('storage-message').textContent = message;
  $('retry').hidden = conflict;
}

function save() {
  report = undefined;
  dirty = true;
  const snapshot = JSON.stringify(S);
  if (!endpoint) {
    try {
      localStorage.setItem('finwise', snapshot);
      dirty = false;
      showStorageError('');
    } catch {
      showStorageError('Browser storage failed. Download a backup before leaving.');
    }
    return;
  }
  const current = ++generation;
  pending = pending.then(async () => {
    if (conflict) return;
    try {
      const result = await dashboardRequest({
        method: 'PUT',
        headers: {'Content-Type': 'application/json', 'X-FinWise-User': String(account?.id)},
        body: `{"revision":${revision},"state":${snapshot}}`
      });
      revision = result.revision;
      if (current === generation) {
        report = result.summary;
        dirty = false;
        showStorageError('');
      }
    } catch (e) {
      showStorageError(conflict
        ? e.message + '. Download your unsaved copy, then reload.'
        : 'Changes have not been saved. ' + e.message);
    }
  });
}

function downloadBackup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], {type:'application/json'}));
  a.download = 'finwise-backup-' + ymd(new Date()) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function restoreBackup(file) {
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
    if (!Finance.validState(data)) throw new Error();
  } catch {
    alert('Choose a FinWise backup JSON file. Use Import for a bank statement.');
    return;
  }
  if (!confirm('Replace your tracker with this backup?')) return;
  setTracker(data);
}

function setTracker(state) {
  S = state;
  month = '';
  save();
  $('dialog').close();
  render();
}

async function initialize() {
  try {
    const result = endpoint && await dashboardRequest();
    revision = result?.revision || 0;
    account = result?.user || null;
    // Browser storage is only used when finwise.html is opened without the server.
    const stored = endpoint ? result?.state : JSON.parse(localStorage.getItem('finwise') || 'null');
    if (stored) {
      S = {...Finance.empty(), ...stored};
      if (!Finance.validState(S)) throw new Error('Invalid saved data');
      report = result?.summary;
    }
    render();
    notify();
    setInterval(notify, 3600000);
  } catch (e) {
    $('main').innerHTML = `<h1>FinWise could not open your tracker</h1>
      <p>${esc(e.message)}. Your saved data has not been replaced.</p>
      <button onclick="location.reload()">Retry</button>`;
  }
}

window.addEventListener('beforeunload', event => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});

async function signOut() {
  await pending;
  if (dirty && !confirm('Some changes are not saved. Sign out anyway?')) return;
  await fetch('/api/logout', {method: 'POST'});
  dirty = false;
  location.replace('/login');
}
