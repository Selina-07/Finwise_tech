"use strict";

const http = require("node:http");
const { mkdirSync, readFileSync } = require("node:fs");
const path = require("node:path");
const Finance = require("./finance");
const Debt = require("./debt");
const Goals = require("./goals");
const { askAI } = require("./assistant");
const { openDatabase } = require("./db");
const { createAuth } = require("./auth");
const { createReminders, resendMailer } = require("./reminders");

const files = new Map([
  ["/", "finwise.html"],
  ["/finwise.html", "finwise.html"],
  ["/finance.js", "finance.js"],
  ["/lending.js", "lending.js"],
  ["/lending-page.js", "lending-page.js"],
  ["/dashboard.js", "dashboard.js"],
  ["/dashboard.css", "dashboard.css"],
  ["/storage.js", "storage.js"],
  ["/spending.js", "spending.js"],
  ["/debt.js", "debt.js"],
  ["/debts-page.js", "debts-page.js"],
  ["/health-page.js", "health-page.js"],
  ["/goals.js", "goals.js"],
  ["/goals-page.js", "goals-page.js"],
  ["/autopay-page.js", "autopay-page.js"],
  ["/cashflow-page.js", "cashflow-page.js"],
  ["/assistant-page.js", "assistant-page.js"],
  ["/reminder-settings.js", "reminder-settings.js"],
  ["/login", "login.html"],
  ["/register", "login.html"],
  ["/login.css", "login.css"],
  ["/login.js", "login.js"],
  ["/assets/inter.woff2", "assets/inter.woff2"],
  ["/assets/logo.png", "assets/logo.png"],
  ["/assets/favicon.png", "assets/favicon.png"],
]);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
};
const maxBytes = 12 * 1024 * 1024;

function startServer(filename, { publicUrl, mailer, now } = {}) {
  const site = publicUrl ? new URL(publicUrl) : null;
  if (site && !["http:", "https:"].includes(site.protocol)) {
    throw new Error("PUBLIC_URL must use HTTP or HTTPS");
  }

  const db = openDatabase(filename);
  const auth = createAuth(db, { secure: site?.protocol === "https:", now });
  const reminders = createReminders(db, { mailer, now });
  const read = db.prepare(
    "SELECT revision, state FROM trackers WHERE user_id = ?",
  );
  const update = db.prepare(`
    UPDATE trackers SET state = ?, revision = revision + 1
    WHERE user_id = ? AND revision = ? RETURNING revision
  `);

  // Preserve data created by the original single-user tracker before accounts existed.
  function createTracker(userId) {
    const old = db
      .prepare(
        `
      SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tracker'
    `,
      )
      .get();
    const first = db.prepare("SELECT COUNT(*) AS n FROM users").get().n === 1;
    const row =
      old && first
        ? db.prepare("SELECT revision, state FROM tracker WHERE id = 1").get()
        : null;
    db.prepare(
      `
      INSERT OR IGNORE INTO trackers(user_id, revision, state) VALUES (?, ?, ?)
    `,
    ).run(userId, row?.revision ?? 0, row?.state ?? null);
  }

  function trackerFor(userId) {
    return read.get(userId) || { revision: 0, state: null };
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    // These directives do not restrict existing inline scripts or stylesheet assets.
    res.setHeader(
      "Content-Security-Policy",
      "base-uri 'self'; object-src 'none'; frame-ancestors 'none'",
    );
    if (site?.protocol === "https:") {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains",
      );
    }

    const json = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(body));
    };
    const error = (status, message) => json(status, { error: message });

    try {
      const host = req.headers.host;
      const port = req.socket.localPort;
      const hosts = site
        ? [site.host]
        : [`127.0.0.1:${port}`, `localhost:${port}`];
      const origin = site ? site.origin : `http://${host}`;
      if (
        !host ||
        !hosts.includes(host) ||
        (req.headers.origin && req.headers.origin !== origin) ||
        req.headers["sec-fetch-site"] === "cross-site"
      ) {
        return error(403, "Request not allowed from this address");
      }

      const url = new URL(req.url, `http://${host}`);
      const file = files.get(url.pathname);
      const user = auth.currentUser(req);

      if (req.method === "GET" && file) {
        if (file === "finwise.html" && !user) {
          res.writeHead(302, { Location: "/login" });
          return res.end();
        }
        let content = readFileSync(path.join(__dirname, file));
        if (file === "finwise.html") {
          content = content
            .toString()
            .replace(
              "<!-- finwise-api -->",
              '<meta name="finwise-api" content="/api/dashboard">',
            );
        }
        res.writeHead(200, {
          "Content-Type":
            types[path.extname(file)] || "application/octet-stream",
        });
        return res.end(content);
      }

      const readBody = async (limit) => {
        if (req.headers["content-type"]?.split(";")[0] !== "application/json") {
          error(415, "Expected JSON");
          return null;
        }
        const declaredLength = Number(req.headers["content-length"] || 0);
        if (declaredLength > limit) {
          error(413, "Request is too large");
          return null;
        }
        let size = 0;
        const chunks = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > limit) {
            error(413, "Request is too large");
            return null;
          }
          chunks.push(chunk);
        }
        try {
          return { data: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
        } catch {
          error(400, "Malformed JSON");
          return null;
        }
      };

      if (
        ["/api/login", "/api/register", "/api/logout"].includes(url.pathname)
      ) {
        if (req.method !== "POST") return error(405, "Use POST");
        if (url.pathname === "/api/logout") {
          auth.logout(req, res);
          return json(200, {});
        }
        const body = await readBody(10000);
        if (!body) return;
        const [status, message, userId] =
          url.pathname === "/api/login"
            ? await auth.login(req, res, body.data)
            : await auth.register(res, body.data);
        if (message) return error(status, message);
        createTracker(userId);
        return json(status, {});
      }

      if (url.pathname === "/api/reminders") {
        if (!user) return error(401, "Please sign in");
        if (req.headers["x-finwise-user"] !== String(user.id)) {
          return error(409, "You signed in to a different account");
        }
        if (req.method === "GET") return json(200, reminders.settings(user));
        if (req.method !== "POST") return error(405, "Use GET or POST");
        const body = await readBody(1000);
        if (!body) return;
        const [status, message] = await reminders.change(user, body.data);
        return message
          ? error(status, message)
          : json(200, reminders.settings(user));
      }

      if (url.pathname === "/api/assistant") {
        if (!user) return error(401, "Please sign in");
        if (req.method !== "POST") return error(405, "Use POST");
        const body = await readBody(30000);
        if (!body) return;
        const question = String(body.data?.question || "").slice(0, 500);
        if (!question) return error(400, "Ask a question");
        return json(200, { answer: await askAI({ ...body.data, question }) });
      }

      const debts = url.pathname === "/api/debts";
      const healthRoute = url.pathname === "/api/health";
      const goalsRoute = url.pathname === "/api/goals";
      if (
        !debts &&
        !healthRoute &&
        !goalsRoute &&
        url.pathname !== "/api/dashboard"
      ) {
        return error(404, "Not found");
      }
      if (!user) return error(401, "Please sign in");

      const today =
        url.searchParams.get("today") ?? new Date().toISOString().slice(0, 10);
      if (!Finance.validDate(today)) return error(400, "Invalid date");
      const row = trackerFor(user.id);

      if (debts) {
        if (req.method !== "GET") return error(405, "Use GET");
        const state = JSON.parse(row.state) || Finance.empty();
        return json(200, {
          revision: row.revision,
          ...Debt.analyze(state, Finance.summarize(state, today)),
        });
      }

      if (goalsRoute) {
        if (req.method !== "GET") return error(405, "Use GET");
        const state = JSON.parse(row.state) || Finance.empty();
        const surplus = Finance.summarize(state, today).averages.left;
        return json(200, {
          revision: row.revision,
          ...Goals.analyze(state, surplus, today),
        });
      }

      if (healthRoute) {
        if (req.method !== "GET") return error(405, "Use GET");
        const state = JSON.parse(row.state) || Finance.empty();
        const { score, parts } = Finance.summarize(state, today).health;
        const factors = parts.map(([name, points, max, why, tip]) => ({
          name,
          points: Math.round(points),
          max,
          why,
          tip: points < max ? tip : null,
        }));
        return json(200, {
          revision: row.revision,
          score,
          factors,
          history: state.scores || [],
        });
      }

      if (req.method === "GET") {
        const state = JSON.parse(row.state);
        return json(200, {
          revision: row.revision,
          state,
          summary: state && Finance.summarize(state, today),
          user: { id: user.id, name: user.name },
        });
      }
      if (req.method !== "PUT") return error(405, "Use GET or PUT");
      if (req.headers["x-finwise-user"] !== String(user.id)) {
        return error(409, "You signed in to a different account");
      }

      const received = await readBody(maxBytes);
      if (!received) return;
      const body = received.data;
      if (
        !Number.isSafeInteger(body?.revision) ||
        !Finance.validState(body.state)
      ) {
        return error(400, "Invalid tracker data");
      }

      const summary = Finance.summarize(body.state, today);
      const result = update.get(
        JSON.stringify(body.state),
        user.id,
        body.revision,
      );
      if (!result) return error(409, "Another tab has saved newer data");
      return json(200, { revision: result.revision, summary });
    } catch (err) {
      // Avoid attempting a second response if a client disconnected mid-request.
      console.error("FinWise request failed:", err.message);
      if (res.headersSent) return res.destroy();
      return error(500, "Could not access FinWise data");
    }
  });

  server.once("listening", reminders.start);
  server.on("close", () => {
    reminders.stop();
    db.close();
  });
  return server;
}

if (require.main === module) {
  const publicUrl = process.env.PUBLIC_URL;
  const folder = process.env.DATA_DIR || path.join(__dirname, "data");
  mkdirSync(folder, { recursive: true });
  const mailer = resendMailer(
    process.env.RESEND_API_KEY,
    process.env.FINWISE_FROM_EMAIL,
  );
  const server = startServer(path.join(folder, "finwise.sqlite"), {
    publicUrl,
    mailer,
  });
  server.listen(
    Number(process.env.PORT || 8787),
    publicUrl ? "0.0.0.0" : "127.0.0.1",
    () => {
      console.log(
        `FinWise is running at ${publicUrl || "http://127.0.0.1:" + server.address().port}`,
      );
    },
  );
}

module.exports = { startServer };
