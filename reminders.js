'use strict';
const {createHash, randomInt, randomUUID} = require('node:crypto');
const Finance = require('./finance');
const Lending = require('./lending');
const MINUTE = 60_000;

function resendMailer(apiKey, from, send = fetch) {
  if (!apiKey?.trim() || !from?.trim()) return null;
  return async ({to, subject, text, key, signal}) => {
    const timeout = AbortSignal.timeout(15_000);
    const response = await send('https://api.resend.com/emails', {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': key},
      body: JSON.stringify({from, to: [to], subject, text}),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    if (!response.ok || !(await response.json()).id) throw new Error('Email could not be sent');
  };
}

// Advance a local calendar date, so clock changes never shift the renewal day.
function dueTomorrow(now, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23'
  });
  const parts = Object.fromEntries(formatter.formatToParts(now).map(p => [p.type, Number(p.value)]));
  if (parts.hour < 9) return null;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
}

function subscriptions(records, date) {
  return records.filter(r => r.type === 'Subscription' && !r.cancel && Finance.validSchedule(r)
    && Finance.nextPaymentDate(r, date) === date);
}

function codeHash(id, code) {
  return createHash('sha256').update(id + ':' + code).digest('hex');
}

function createReminders(db, {mailer, now = Date.now} = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS reminders (
    user_id INTEGER PRIMARY KEY, enabled INTEGER DEFAULT 0, time_zone TEXT,
    code_hash TEXT, attempts INTEGER DEFAULT 0, requested INTEGER, window_start INTEGER, requests INTEGER,
    failed INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS reminder_deliveries (
    user_id INTEGER, due TEXT, mail_key TEXT, retry_at INTEGER, sent INTEGER DEFAULT 0,
    PRIMARY KEY (user_id, due)
  )`);
  const read = db.prepare('SELECT * FROM reminders WHERE user_id = ?');
  const pending = row => Boolean(row?.code_hash && row.requested + 10 * MINUTE > now() && row.attempts < 5);
  const controller = new AbortController();
  const {signal} = controller;

  function settings(user) {
    const row = read.get(user.id);
    return {enabled: Boolean(row?.enabled), configured: Boolean(mailer), email: user.email,
      timeZone: row?.time_zone ?? null, pending: pending(row), failed: Boolean(row?.failed)};
  }

  async function change({id, email}, body) {
    const action = body?.action;
    if (action === 'disable') {
      db.prepare('UPDATE reminders SET enabled = 0, code_hash = NULL, failed = 0 WHERE user_id = ?').run(id);
      return [200];
    }
    if (action !== 'request' && action !== 'verify') return [400, 'Unknown reminder action'];
    if (!mailer) return [503, 'Email reminders are not configured'];
    const row = read.get(id);
    if (row?.enabled) return [409, 'Reminders are already enabled'];
    if (action === 'verify') {
      if (row?.attempts >= 5) return [429, 'Too many attempts. Request a new code'];
      if (!pending(row)) return [400, 'Request a new verification code'];
      if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code) || codeHash(id, body.code) !== row.code_hash) {
        db.prepare('UPDATE reminders SET attempts = attempts + 1 WHERE user_id = ?').run(id);
        return [400, 'Incorrect verification code'];
      }
      db.prepare('UPDATE reminders SET enabled = 1, code_hash = NULL WHERE user_id = ?').run(id);
      return [200];
    }
    const {timeZone} = body;
    if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 80) return [400, 'Invalid time zone'];
    try {
      new Intl.DateTimeFormat('en', {timeZone});
    } catch {
      return [400, 'Invalid time zone'];
    }
    if (/[,;<>\x00-\x1f]/.test(email)) return [400, 'Invalid account email'];
    const time = now();
    if (row && time - row.requested < MINUTE) return [429, 'Wait a minute before requesting another code'];
    const fresh = !row || time - row.window_start >= 60 * MINUTE;
    if (!fresh && row.requests >= 5) return [429, 'Too many code requests. Try again in an hour'];
    const code = String(randomInt(100000, 1000000));
    const hash = codeHash(id, code);
    // Reserve the request before awaiting the mail service. Disabling retains the rate limit.
    db.prepare(`INSERT OR REPLACE INTO reminders
      (user_id, time_zone, code_hash, requested, window_start, requests) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(id, timeZone, hash, time, fresh ? time : row.window_start, fresh ? 1 : row.requests + 1);
    try {
      await mailer({to: email, key: randomUUID(), signal, subject: 'Verify your FinWise reminders',
        text: 'Your FinWise verification code is ' + code + '. It expires in 10 minutes.\n\n' +
          'Enter it in FinWise to enable subscription and repayment reminders. If you did not request this, ignore this email.'});
    } catch {
      if (!signal.aborted) db.prepare('UPDATE reminders SET code_hash = NULL WHERE user_id = ? AND code_hash = ?').run(id, hash);
      return [502, 'Could not send a verification code. Please try again later'];
    }
    return [200];
  }

  // Claim a digest before sending. A crash or timeout retries with the same provider key.
  const claim = db.prepare(`INSERT INTO reminder_deliveries (user_id, due, mail_key, retry_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, due) DO UPDATE SET retry_at = excluded.retry_at
    WHERE sent = 0 AND retry_at <= ? RETURNING mail_key`);
  const tracker = db.prepare(`SELECT email, json_extract(state, '$.rec') AS records,
    CASE WHEN instr(state, '"due"') AND instr(state, ?) THEN json_extract(state, '$.tx') END AS transactions FROM reminders
    JOIN users ON users.id = reminders.user_id JOIN trackers ON trackers.user_id = users.id
    WHERE reminders.user_id = ? AND enabled = 1 AND time_zone = ? AND state IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM reminder_deliveries d WHERE d.user_id = users.id AND d.due = ?
      AND (d.sent = 1 OR d.retry_at > ?))`);
  let running = false, timer;
  async function run() {
    if (!mailer || running || signal.aborted) return;
    running = true;
    try {
      const accounts = db.prepare('SELECT user_id, time_zone FROM reminders WHERE enabled = 1').all();
      for (const {user_id: id, time_zone: zone} of accounts) {
        const time = now();
        const due = dueTomorrow(time, zone);
        if (!due) continue;
        const date = due.toISOString().slice(0, 10);
        // Only materialize transaction history when tomorrow appears as a due date.
        const row = tracker.get(date, id, zone, date, time);
        if (!row?.records) continue;
        const items = subscriptions(JSON.parse(row.records), date);
        const repayments = row.transactions ? Lending.analyze(JSON.parse(row.transactions)).entries
          .filter(e => e.due === date && e.remaining > 0 && !e.review) : [];
        if (!items.length && !repayments.length) continue;
        const delivery = claim.get(id, date, randomUUID(), time + 5 * MINUTE, time);
        if (!delivery) continue;
        const lines = items.map(r => '- ' + r.n.replace(/\s+/g, ' ').slice(0, 150) + ' — ₹' +
          r.a.toLocaleString('en-IN', {maximumFractionDigits: 2}));
        // Keep personal names and statement notes out of the email provider.
        for (const e of repayments) {
          lines.push('- ' + (e.kind === 'Lent' ? 'To receive' : 'To pay') + ' — ₹' +
            e.remaining.toLocaleString('en-IN', {maximumFractionDigits: 2}) + ' (Borrowed & Lent)');
        }
        let failed = 0;
        try {
          await mailer({to: row.email, key: delivery.mail_key, signal,
            subject: repayments.length ? 'FinWise payments due tomorrow' : 'FinWise subscription renewal reminder',
            text: (repayments.length ? 'Payments' : 'Subscriptions') + ' due tomorrow (' + date + ')\n\n' + lines.join('\n') +
              '\n\nYou can turn off these emails in FinWise under Autopay.'});
        } catch {
          failed = 1;
        }
        if (signal.aborted) return;
        if (!failed) db.prepare('UPDATE reminder_deliveries SET sent = 1 WHERE user_id = ? AND due = ?').run(id, date);
        db.prepare('UPDATE reminders SET failed = ? WHERE user_id = ? AND enabled = 1').run(failed, id);
      }
    } finally {
      running = false;
    }
  }

  function start() {
    if (!mailer) return;
    const tick = () => run().catch(() => console.error('Could not check FinWise reminders'));
    timer = setInterval(tick, MINUTE);
    timer.unref();
    tick();
  }

  function stop() {
    clearInterval(timer);
    controller.abort();
  }
  return {settings, change, run, start, stop};
}

module.exports = {createReminders, resendMailer};
