# FinWise Phase 1 — Authentication and Database Reliability

This patch is designed for the existing FinWise Node.js + SQLite application. It does not change the frontend, financial calculations, reminders implementation, or teammate feature modules.

## Files in this patch

| Patch file          | Destination in FinWise | Action                |
| ------------------- | ---------------------- | --------------------- |
| `db.js`             | `db.js`                | Add new file          |
| `auth.js`           | `auth.js`              | Replace existing file |
| `server.js`         | `server.js`            | Replace existing file |
| `test/auth.test.js` | `test/auth.test.js`    | Add new file          |

No new npm package is required. The existing project requires Node.js `>=22.13.0`.

## Before applying

1. Stop the running FinWise server.
2. Make a copy of the complete project folder.
3. Back up `data/finwise.sqlite` (or the database file configured through `DATA_DIR`).
4. Do not delete or recreate the existing database. The migration is designed to preserve the existing `users`, `sessions`, `trackers`, and tracker JSON data.

## Apply

Copy the four files to the destinations in the table above. Keep all other existing files unchanged.

## Run

From the FinWise project root:

```bash
node --version
npm test
npm start
```

The Node version must be at least `22.13.0`.

Open `http://127.0.0.1:8787` unless a different `PORT` is configured.

## Phase 1 checks

The new `test/auth.test.js` checks:

- Password hashes are stored instead of plaintext passwords.
- Registration creates a session cookie with the expected security attributes.
- Login rate limits survive recreation of the authentication service.
- The 15-minute login attempt window resets.
- Logout revokes the server-side session.
- Re-running the database initializer preserves existing user and tracker records.

The existing project test suite must also pass. In particular, review `test/dashboard.test.js`, `test/reminders.test.js`, `test/debt.test.js`, `test/goals.test.js`, `test/health.test.js`, and `test/client.test.js` for regressions.

## Important limitations / deployment notes

- SQLite WAL mode improves local file-backed reader/writer behaviour; it does not make SQLite a distributed database for multiple application hosts sharing an arbitrary network filesystem.
- The login limiter is persisted in SQLite and keyed by a hash of the client address and normalized email. Deployments behind a reverse proxy must configure a trusted proxy/network boundary correctly. This server intentionally does not trust arbitrary `X-Forwarded-For` headers.
- HTTPS deployments must set `PUBLIC_URL` to the public HTTPS origin so the session cookie receives the `Secure` attribute.
- This phase does not implement password reset, email-based account recovery, MFA, or encryption-at-rest. Those require separate product and operational decisions.
- Do not expose the SQLite database directory as a static web directory or commit database files or secrets.

## Rollback

Stop the server, restore the backed-up `auth.js` and `server.js`, remove the added `db.js` and `test/auth.test.js`, and restore the database backup if you need to roll back schema changes. Keep the database backup until the new version has been tested with real project data.
