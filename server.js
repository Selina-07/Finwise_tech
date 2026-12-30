'use strict';

const http = require('node:http');
const {DatabaseSync} = require('node:sqlite');
const {mkdirSync, readFileSync} = require('node:fs');
const path = require('node:path');
const Finance = require('./finance');
const Debt = require('./debt');
const Goals = require('./goals');
const {createAuth} = require('./auth');
const {createReminders, resendMailer} = require('./reminders');

const files = new Map([
  ['/', 'finwise.html'], ['/finwise.html', 'finwise.html'],
  ['/finance.js', 'finance.js'], ['/dashboard.js', 'dashboard.js'],
  ['/dashboard.css', 'dashboard.css'], ['/storage.js', 'storage.js'],
  ['/debt.js', 'debt.js'], ['/debts-page.js', 'debts-page.js'],
  ['/health-page.js', 'health-page.js'],
  ['/goals.js', 'goals.js'], ['/goals-page.js', 'goals-page.js'],
  ['/reminder-settings.js', 'reminder-settings.js'], ['/cashflow-page.js', 'cashflow-page.js'],
  ['/login', 'login.html'], ['/register', 'login.html'],
  ['/login.css', 'login.css'], ['/login.js', 'login.js'],
  ['/assets/inter.woff2', 'assets/inter.woff2']
]);
const types = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2'};
const maxBytes = 12 * 1024 * 1024;

function startServer(filename, {publicUrl, mailer, now} = {}) {
  const site = publicUrl ? new URL(publicUrl) : null;
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE IF NOT EXISTS trackers (
    user_id INTEGER PRIMARY KEY,
    revision INTEGER NOT NULL,
    state TEXT
  )`);
  const auth = createAuth(db, {secure: site?.protocol === 'https:'});
  const reminders = createReminders(db, {mailer, now});
  const read = db.prepare('SELECT revision, state FROM trackers WHERE user_id = ?');
  // Only update the exact revision the client read, even across separate tabs.
  const update = db.prepare(`UPDATE trackers SET state = ?, revision = revision + 1
    WHERE user_id = ? AND revision = ? RETURNING revision`);

  // Records saved before accounts existed go to the first account created.
  function createTracker(userId) {
    const old = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tracker'").get();
    const first = db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 1;
    const row = old && first ? db.prepare('SELECT revision, state FROM tracker WHERE id = 1').get() : null;
    db.prepare('INSERT OR IGNORE INTO trackers VALUES (?, ?, ?)').run(userId, row?.revision ?? 0, row?.state ?? null);
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const json = (status, body) => {
      res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
      res.end(JSON.stringify(body));
    };
    const error = (status, message) => json(status, {error: message});
    try {
      const host = req.headers.host;
      const port = req.socket.localPort;
      const hosts = site ? [site.host] : [`127.0.0.1:${port}`, `localhost:${port}`];
      const origin = site ? site.origin : `http://${host}`;
      if (!hosts.includes(host) || (req.headers.origin && req.headers.origin !== origin)) {
        return error(403, 'Request not allowed from this address');
      }
      const url = new URL(req.url, `http://${host}`);
      const file = files.get(url.pathname);
      const user = auth.currentUser(req);
      if (req.method === 'GET' && file) {
        if (file === 'finwise.html' && !user) {
          res.writeHead(302, {Location: '/login'});
          return res.end();
        }
        let content = readFileSync(path.join(__dirname, file));
        if (file === 'finwise.html') {
          content = content.toString().replace('<!-- finwise-api -->', '<meta name="finwise-api" content="/api/dashboard">');
        }
        res.writeHead(200, {'Content-Type': types[path.extname(file)]});
        return res.end(content);
      }
      const readBody = async limit => {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return error(415, 'Expected JSON');
        let size = 0;
        const chunks = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > limit) return error(413, 'Request is too large');
          chunks.push(chunk);
        }
        try {
          return {data: JSON.parse(Buffer.concat(chunks).toString('utf8'))};
        } catch {
          return error(400, 'Malformed JSON');
        }
      };
      if (['/api/login', '/api/register', '/api/logout'].includes(url.pathname)) {
        if (req.method !== 'POST') return error(405, 'Use POST');
        if (url.pathname === '/api/logout') {
          auth.logout(req, res);
          return json(200, {});
        }
        const body = await readBody(10000);
        if (!body) return;
        const [status, message, userId] = url.pathname === '/api/login'
          ? await auth.login(req, res, body.data) : await auth.register(res, body.data);
        if (message) return error(status, message);
        createTracker(userId);
        return json(status, {});
      }
      if (url.pathname === '/api/reminders') {
        if (!user) return error(401, 'Please sign in');
        if (req.headers['x-finwise-user'] !== String(user.id)) return error(409, 'You signed in to a different account');
        if (req.method === 'GET') return json(200, reminders.settings(user));
        if (req.method !== 'POST') return error(405, 'Use GET or POST');
        const body = await readBody(1000);
        if (!body) return;
        const [status, message] = await reminders.change(user, body.data);
        return message ? error(status, message) : json(200, reminders.settings(user));
      }
      const debts = url.pathname === '/api/debts';
      const healthRoute = url.pathname === '/api/health';
      const goalsRoute = url.pathname === '/api/goals';
      if (!debts && !healthRoute && !goalsRoute && url.pathname !== '/api/dashboard') return error(404, 'Not found');
      if (!user) return error(401, 'Please sign in');
      const today = url.searchParams.get('today') ?? new Date().toISOString().slice(0, 10);
      if (!Finance.validDate(today)) return error(400, 'Invalid date');
      if (debts) {
        if (req.method !== 'GET') return error(405, 'Use GET');
        const row = read.get(user.id);
        const state = JSON.parse(row.state) || Finance.empty();
        return json(200, {revision: row.revision, ...Debt.analyze(state, Finance.summarize(state, today))});
      }
      if (goalsRoute) {
        if (req.method !== 'GET') return error(405, 'Use GET');
        const row = read.get(user.id);
        const state = JSON.parse(row.state) || Finance.empty();
        const surplus = Finance.summarize(state, today).averages.left;
        return json(200, {revision: row.revision, ...Goals.analyze(state, surplus, today)});
      }
      if (healthRoute) {
        if (req.method !== 'GET') return error(405, 'Use GET');
        const row = read.get(user.id);
        const state = JSON.parse(row.state) || Finance.empty();
        const {score, parts} = Finance.summarize(state, today).health;
        const factors = parts.map(([name, points, max, why, tip]) =>
          ({name, points: Math.round(points), max, why, tip: points < max ? tip : null}));
        return json(200, {revision: row.revision, score, factors, history: state.scores || []});
      }
      if (req.method === 'GET') {
        const row = read.get(user.id);
        const state = JSON.parse(row.state);
        return json(200, {revision: row.revision, state, summary: state && Finance.summarize(state, today),
          user: {id: user.id, name: user.name}});
      }
      if (req.method !== 'PUT') return error(405, 'Use GET or PUT');
      // A tab left open from another account must not overwrite this one.
      if (req.headers['x-finwise-user'] !== String(user.id)) return error(409, 'You signed in to a different account');
      const received = await readBody(maxBytes);
      if (!received) return;
      const body = received.data;
      if (!Number.isSafeInteger(body?.revision) || !Finance.validState(body.state)) {
        return error(400, 'Invalid tracker data');
      }
      const summary = Finance.summarize(body.state, today);
      const result = update.get(JSON.stringify(body.state), user.id, body.revision);
      if (!result) return error(409, 'Another tab has saved newer data');
      json(200, {revision: result.revision, summary});
    } catch (err) {
      console.error(err.message);
      error(500, 'Could not access FinWise data');
    }
  });
  server.once('listening', reminders.start);
  server.on('close', () => {
    reminders.stop();
    db.close();
  });
  return server;
}

if (require.main === module) {
  // Set PUBLIC_URL (for example https://finwise.example.com) when you deploy.
  const publicUrl = process.env.PUBLIC_URL;
  const folder = process.env.DATA_DIR || path.join(__dirname, 'data');
  mkdirSync(folder, {recursive: true});
  const mailer = resendMailer(process.env.RESEND_API_KEY, process.env.FINWISE_FROM_EMAIL);
  const server = startServer(path.join(folder, 'finwise.sqlite'), {publicUrl, mailer});
  server.listen(Number(process.env.PORT || 8787), publicUrl ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`FinWise is running at ${publicUrl || 'http://127.0.0.1:' + server.address().port}`);
  });
}
module.exports = {startServer};
