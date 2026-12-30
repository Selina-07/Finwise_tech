'use strict';

const http = require('node:http');
const {DatabaseSync} = require('node:sqlite');
const {mkdirSync, readFileSync} = require('node:fs');
const path = require('node:path');
const Finance = require('./finance');
const Debt = require('./debt');

const files = new Map([
  ['/', 'finwise.html'], ['/finwise.html', 'finwise.html'],
  ['/finance.js', 'finance.js'], ['/dashboard.js', 'dashboard.js'],
  ['/dashboard.css', 'dashboard.css'], ['/storage.js', 'storage.js'],
  ['/debt.js', 'debt.js'], ['/debts-page.js', 'debts-page.js'],
  ['/health-page.js', 'health-page.js'],
  ['/assets/inter.woff2', 'assets/inter.woff2']
]);
const types = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2'};
const maxBytes = 12 * 1024 * 1024;

function startServer(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE IF NOT EXISTS tracker (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL,
    state TEXT
  );
  INSERT OR IGNORE INTO tracker VALUES (1, 0, NULL);`);
  const read = db.prepare('SELECT revision, state FROM tracker WHERE id = 1');
  // Only update the exact revision the client read, even across separate tabs.
  const update = db.prepare(`UPDATE tracker SET state = ?, revision = revision + 1
    WHERE id = 1 AND revision = ? RETURNING revision`);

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
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host) ||
          (req.headers.origin && req.headers.origin !== `http://${host}`)) {
        return error(403, 'Local access only');
      }
      const url = new URL(req.url, `http://${host}`);
      const file = files.get(url.pathname);
      if (req.method === 'GET' && file) {
        let content = readFileSync(path.join(__dirname, file));
        if (file === 'finwise.html') {
          content = content.toString().replace('<!-- finwise-api -->', '<meta name="finwise-api" content="/api/dashboard">');
        }
        res.writeHead(200, {'Content-Type': types[path.extname(file)]});
        return res.end(content);
      }
      const debts = url.pathname === '/api/debts';
      const healthRoute = url.pathname === '/api/health';
      if (!debts && !healthRoute && url.pathname !== '/api/dashboard') return error(404, 'Not found');
      const today = url.searchParams.get('today') ?? new Date().toISOString().slice(0, 10);
      if (!Finance.validDate(today)) return error(400, 'Invalid date');
      if (debts) {
        if (req.method !== 'GET') return error(405, 'Use GET');
        const row = read.get();
        const state = JSON.parse(row.state) || Finance.empty();
        return json(200, {revision: row.revision, ...Debt.analyze(state, Finance.summarize(state, today))});
      }
      if (healthRoute) {
        if (req.method !== 'GET') return error(405, 'Use GET');
        const row = read.get();
        const state = JSON.parse(row.state) || Finance.empty();
        const {score, parts} = Finance.summarize(state, today).health;
        const factors = parts.map(([name, points, max, why, tip]) =>
          ({name, points: Math.round(points), max, why, tip: points < max ? tip : null}));
        return json(200, {revision: row.revision, score, factors, history: state.scores || []});
      }
      if (req.method === 'GET') {
        const row = read.get();
        const state = JSON.parse(row.state);
        return json(200, {revision: row.revision, state, summary: state && Finance.summarize(state, today)});
      }
      if (req.method !== 'PUT') return error(405, 'Use GET or PUT');
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return error(415, 'Expected JSON');
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes) return error(413, 'Tracker data exceeds 12 MB');
        chunks.push(chunk);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return error(400, 'Malformed JSON');
      }
      if (!Number.isSafeInteger(body?.revision) || !Finance.validState(body.state)) {
        return error(400, 'Invalid tracker data');
      }
      const summary = Finance.summarize(body.state, today);
      const result = update.get(JSON.stringify(body.state), body.revision);
      if (!result) return error(409, 'Another tab has saved newer data');
      json(200, {revision: result.revision, summary});
    } catch (err) {
      console.error(err.message);
      error(500, 'Could not access FinWise data');
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (require.main === module) {
  const folder = path.join(__dirname, 'data');
  mkdirSync(folder, {recursive: true});
  const server = startServer(path.join(folder, 'finwise.sqlite'));
  server.listen(Number(process.env.PORT || 8787), '127.0.0.1', () => {
    console.log(`FinWise is running at http://127.0.0.1:${server.address().port}`);
  });
}
module.exports = {startServer};
