# Nefonym — your corner of the void

A realtime chat app with a **Nocturne**-themed UI (deep void + aurora accents — deliberately not a
Discord clone). Anyone can drop in as a **guest**, pick a name (or stay **Anon**), and start talking —
no account required. Register a free account and you get more powers: **create servers**, make them
**public, link-only or broadcast**, share invite links, and your server list **syncs across every
device**. Admins are accounts with the `admin` role — **one login for everything**.

> 👑 The bar at the bottom is **Nefonym+** — a membership checkout (`/pay`). Pick a plan, enter any card
> details, and get an invoice-style receipt. Card fields are stored only as hashes; nothing is charged.

---

## Features

- **Guest chat, zero signup** — send messages instantly as *Anon* or with a display name
- **One account system** — users and admins share the same registration/login; admins are users with
  the `admin` **role** (bootstrap via `ADMIN_USERNAME` / `ADMIN_PASSWORD`)
- **Create your own server** — logged-in users create servers with a **link-only** or **public**
  visibility, share the invite link (`/s/<uuid>`), rename, change the cooldown, set a **welcome
  message**, or delete it later
- **Three visibility levels** — `link` (invite only), `public` (in the directory), or `all` (**admin
  only**: shown in every visitor’s sidebar)
- **Join info screen** — opening a server you haven't joined shows a branded info card (description,
  welcome message, member count, cooldown) with a **Join** button before you enter
- **Public directory** — public/broadcast servers are listed for everyone to browse and join with one click
- **Servers I messaged, remembered** — guests get a sidebar of servers they've joined (saved in
  localStorage); logged-in users get the same list **synced to their account** (any device)
- **UUID server ids** — servers use `CHAR(36)` UUIDs; existing databases are ALTERed automatically on
  boot (old numeric ids survive as strings)
- **Onboarding** — first-time visitors get a short welcome flow (name, feature tour, where to go next)
- **Realtime** — WebSockets push new/edit/deleted messages, **“X people are typing…”** and online counts
- **Reply & edit** — reply to any message (quoted), edit your own, delete your own
- **Admin powers** — role-gated console: create/rename/delete servers & channels (with the `all`
  visibility option), per-server cooldown (default 5s, `0` = off), 4000-char limit, delete *any* message
- **Tracking (admin-only)** — every session logs IP, approximate geo-location, browser/device and page
  visits. Only admins view it (admin console → **Footprints**)
- **Membership checkout** — multi-plan Nefonym+ upsell with a realistic card form and invoice-style
  receipt. Fields are logged server-side (card/CVV stored only as SHA-256 hashes, last-4 only)
- **Graceful degradation** — if the backend is unreachable the frontend still renders with a clear
  “Backend inactive” banner

## Tech stack

| Layer    | Tech                                                        |
| -------- | ----------------------------------------------------------- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Framer Motion      |
| Backend  | Node.js, Express, `ws` WebSockets                            |
| Database | MySQL (`mysql2`) — with an automatic in-memory fallback      |
| Security | Helmet, express-rate-limit, bcrypt, JWT httpOnly cookies, parameterized SQL |

---

## Quick start (local dev)

```bash
npm install        # or: bun install
cp env.example .env   # fill in MYSQL_HOST/USER/PASSWORD/DATABASE (or DATABASE_URL), JWT_SECRET, admin creds
npm run dev        # Vite on :3000, API+WS on :3001 (proxied)
```

- Frontend: `http://localhost:3000`
- **Tables are created automatically** the first time the app boots with a reachable MySQL config
  (`server/schema.sql` runs `CREATE TABLE IF NOT EXISTS` — no manual migration, ever). Boot log says
  `Connected to MySQL — schema applied`. Check `/api/health` — `"db": "mysql"` means connected,
  `"db": "memory"` means demo mode (and `dbError` says why if the connection failed).
- If MySQL is missing/unreachable the server falls back to an **in-memory store** (demo mode — everything
  works, and data **survives restarts** via a gitignored `data/db.json`; delete that file to reset).

### Environment variables

| Variable          | Required | Purpose                                                                   |
| ----------------- | -------- | ------------------------------------------------------------------------- |
| `MYSQL_HOST`      | prod     | MySQL host (cPanel: usually `localhost`).                                 |
| `MYSQL_PORT`      | optional | MySQL port (default `3306`).                                              |
| `MYSQL_USER`      | prod     | MySQL user.                                                               |
| `MYSQL_PASSWORD`  | prod     | MySQL password.                                                           |
| `MYSQL_DATABASE`  | prod     | MySQL database name (cPanel names it like `user_nefonym`).                |
| `MYSQL_SSL`       | optional | `true` if your host requires TLS.                                         |
| `DATABASE_URL`    | alt      | Alternative to the five `MYSQL_*` fields: a single `mysql://` URL.         |
| `JWT_SECRET`      | prod     | Secret for user session tokens. Generate: `openssl rand -hex 48`.         |
| `ADMIN_USERNAME`  | yes*     | Bootstrap **admin user** (created on first boot with role `admin`).       |
| `ADMIN_PASSWORD`  | yes*     | Bootstrap admin password. Make it strong.                                 |
| `PORT`            | host     | Injected by the host (cPanel / Freebuff). Production binds here.          |
| `BACKEND_PORT`    | optional | Overrides the backend port (dev uses `PORT + 1` automatically).           |
| `VITE_API_URL`    | separate | Frontend-only (build time). Base URL of the API. Unset → same origin.     |
| `VITE_WS_URL`     | optional | Frontend-only (build time). WS URL; derived from `VITE_API_URL` if unset. |
| `CORS_ORIGIN`     | separate | Backend-only. Comma-separated frontend origins to allow, or `*`.          |
| `COOKIE_SECURE`   | optional | Backend-only. `false` if the backend URL is plain http.                   |

\* Without admin credentials you cannot log in to the admin console.

---

## Scripts

| Command            | What it does                                            |
| ------------------ | ------------------------------------------------------- |
| `npm run dev`      | Vite dev server + Express/WS backend together (concurrently) |
| `npm run dev:web`  | Frontend only (Vite)                                    |
| `npm run dev:api`  | Backend only (Express + WS)                             |
| `npm run build`    | Builds the frontend into `dist/`                        |
| `npm start`        | Production: serves `dist/` **and** the API/WS from one Express process |
| `npm run smoke`    | Full integration test suite (boots the API in-memory)   |

---

## Hosting on cPanel (Node.js app + MySQL)

cPanel runs Node apps through **“Setup Node.js App”** (Passenger), and MySQL is built into cPanel.

### 1. Prepare the code

1. Push this repo to your git host and clone it into the hosting account (or upload a zip and extract it
   into, e.g., `nodeapp/nefonym`).
2. Build the frontend **before** uploading — or run the build on the server after `npm install`:

   ```bash
   npm install
   npm run build        # creates dist/
   ```

   Upload everything **including `dist/`** and `node_modules/` (or run `npm install` inside the app dir
   via **Terminal** in cPanel).

### 2. Create the MySQL database

1. cPanel → **MySQL Databases**.
2. Create a database (e.g. `cpaneluser_nefonym`) and a user (e.g. `cpaneluser_nfuser`).
3. Add the user to the database and **grant ALL PRIVILEGES**.
4. Note these four values: host (usually `localhost`), database name, user, password.

   > The schema (tables) is created **automatically** the first time the app boots with a valid MySQL
   > config — no manual import needed.

### 3. Register the Node.js app

1. cPanel → **Setup Node.js App** → **Create Application**.
2. Example settings:
   - **Node.js version:** 18.x or 20.x (LTS)
   - **Application root:** `nefonym` (or wherever you uploaded it)
   - **Application URL:** your subdomain/domain
   - **Application startup file:** `server/index.mjs`  ← must point at the server entry
3. In the **Environment variables** section add:

   | Key              | Value                                    |
   | ---------------- | ---------------------------------------- |
   | `NODE_ENV`       | `production`                             |
   | `MYSQL_HOST`     | `localhost`                              |
   | `MYSQL_PORT`     | `3306`                                   |
   | `MYSQL_USER`     | your MySQL user                          |
   | `MYSQL_PASSWORD` | your MySQL password                      |
   | `MYSQL_DATABASE` | your MySQL database name                 |
   | `JWT_SECRET`     | a long random string (`openssl rand -hex 48`) |
   | `ADMIN_USERNAME` | your admin username                      |
   | `ADMIN_PASSWORD` | a strong admin password                  |

   (Alternatively drop a `.env` file in the app root with the same keys — the server loads `.env` and
   `.env.local`, with `.env.local` winning.)

4. Click **Create** / **Restart**.
5. The app serves the built `dist/` **and** the API from the same process, so the URL is exactly
   `https://your-app-url` — no extra port or path.

### 4. First login

1. Open your app URL → click **Admin** (or go to `/admin`) and log in with the `ADMIN_USERNAME` /
   `ADMIN_PASSWORD` you set — it's the same login as regular accounts, your account just has the
   `admin` role. Admin-created servers default to **Broadcast** (shown in every visitor's sidebar), and
   you can switch them to **Public** or **Link only** anytime.
2. Visitors get a short **onboarding** on their first visit, then can register an account and **create
   their own servers** (link-only or public) and share the invite link.
3. The Nefonym+ upsell bar is always visible; `/pay` is the membership checkout (multi-plan, realistic
   card form, invoice-style receipt). Footprint data (IPs/locations/visits) is visible only to you, in
   **Footprints** under the admin console.

### Troubleshooting (cPanel)

**First: run the diagnostic on the server.** In cPanel → **Terminal**, inside the app directory:

```bash
cd ~/nodeapp/nefonym   # or wherever your Application root is
node scripts/cpanel-check.mjs
```

It prints PASS/FAIL for everything that matters (Node version, `dist/` presence, env vars — **without
showing their values** —, the port the server will bind, and MySQL connectivity) and tells you exactly
what to fix.

- **Blank page / 502:** make sure `server/index.mjs` is the startup file and that `npm run build` output
  (`dist/`) exists in the app root.
- **Wrong port / 502:** the server binds the port Passenger routes to when it sees a built `dist/` (or
  `NODE_ENV=production`). Missing `dist/` = wrong port = 502. Build it, then restart.
- **“⚠ MySQL is configured but the connection FAILED”** in the app logs: one of `MYSQL_HOST` /
  `MYSQL_PORT` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE` is wrong, or the DB is unreachable.
  **No tables are created until it connects** — fix it and restart. Success looks like `[db] Connected to
  MySQL — schema applied`. `/api/health` also reports the failure reason as `dbError`.
- **“Access denied for user…”**: double-check the MySQL username/password and that the user was added to
  the database with ALL PRIVILEGES in **MySQL Databases**.
- **Ports:** cPanel/Passenger injects `PORT` automatically — don’t set it manually unless you know what
  you’re doing.
- **HTTPS:** prefer HTTPS on the URL; admin/user cookies work fine on http (sameSite=lax) but are
  Secure-only when hosting the frontend separately.

---

## Hosting the frontend and backend separately

The app is split into two deployable halves: a **static frontend** (everything Vite builds into
`dist/`) and a **Node.js backend** (`server/` — the Express API + WebSocket hub). You don't need to
change any code to host them apart; the frontend just needs to know where the backend lives.

### How it works

| What                       | Where it goes                                        |
| -------------------------- | ---------------------------------------------------- |
| `npm run build` output (`dist/`) | Any static host (cPanel File Manager, Netlify, Vercel, S3…) |
| `server/` + `node_modules/`      | Any Node host (cPanel “Setup Node.js App”, Render, Railway, Fly…) |

Three pieces make them talk:

1. **`VITE_API_URL`** — set at **build time** on the frontend so it calls the backend instead of its own
   origin. Example: `VITE_API_URL=https://api.yourdomain.com`. (Leave unset and it behaves exactly as
   before: same-origin via the dev proxy or `npm start`.)
2. **`CORS_ORIGIN`** — set on the **backend** to the exact frontend URL(s) it should accept, e.g.
   `CORS_ORIGIN=https://nefonym.yourdomain.com` (comma-separate more). This also flips the admin/user/guest
   cookies to `SameSite=None; Secure` so the browser will send them cross-site.
3. **HTTPS on the backend URL** — required once cookies are `Secure` (every cPanel/Netlify/Render URL has
   free SSL). If your backend is stuck on plain http, set `COOKIE_SECURE=false` (logins then won't persist
   cross-origin — acceptable for a dev test only).

The WebSocket needs no extra config: the frontend derives `wss://` from `VITE_API_URL` (or you can pin
`VITE_WS_URL` explicitly) and passes the guest id as `?gid=` so presence works even before the cookie
round-trip.

### Option A — cPanel: static frontend + Node backend

**Frontend (static):**

1. On any machine: `npm install && VITE_API_URL=https://api.yourdomain.com npm run build`.
2. Upload the **contents of `dist/`** to your web root (e.g. `public_html/nefonym/` or a subdomain's
   document root) via **File Manager**.

**Backend (Node app):**

1. Upload the repo (or `git clone` it) somewhere outside the web root, e.g. `nodeapp/nefonym/`, and run
   `npm install` in it (cPanel → Terminal). You do **not** need `dist/` here.
2. cPanel → **Setup Node.js App** → Create Application:
   - Application root: `nodeapp/nefonym`
   - Startup file: `server/index.mjs`
   - Application URL: your API subdomain (e.g. `api.yourdomain.com`)
3. Environment variables for the Node app: the same MySQL/JWT/admin keys as the single-app section, plus
   `CORS_ORIGIN=https://nefonym.yourdomain.com` (your exact frontend URL).

4. Done. Visit the frontend URL — it talks to the backend through `VITE_API_URL`. Admin/user login works
   because both sides are on HTTPS and cookies are `SameSite=None`.

> 📦 **Prefer one cPanel app?** That's still fully supported — see the single-app section above.

### Option B — Any static host + any Node host (Netlify / Vercel + Render / Railway / Fly)

1. **Backend:** deploy the repo to Render/Railway/Fly as a Node service with start command `npm start`
   (or `node server/index.mjs` with `NODE_ENV=production`). Set the env vars above plus `CORS_ORIGIN`.
2. **Frontend:** deploy to Netlify/Vercel with build command `npm run build`, output directory `dist`,
   and environment variable `VITE_API_URL=https://<your-backend-host>`. Point your domain at it.
3. Add a redirect rule so unknown paths return `index.html` (Netlify: `/* /index.html 200`; Vercel:
   `rewrites: [{ "source": "/(.*)", "destination": "/index.html" }]`). This matters for invite links
   (`/s/42`) when the frontend is hosted separately.

### Sanity checklist (separate hosting)

- [ ] Frontend was built **with** `VITE_API_URL` (check the bundle for `https://api.…`)
- [ ] Backend has `CORS_ORIGIN` set to the exact frontend origin (no trailing slash)
- [ ] Both URLs are HTTPS
- [ ] `curl -I -H "Origin: https://your-frontend" https://api.yourdomain.com/api/health` shows
      `Access-Control-Allow-Origin` matching your frontend

---

## Deploy & push (release workflow)

### 1. Push code to GitHub

```bash
git status                    # review what changed first
git add .                     # stages everything; node_modules/, dist/ and .env are already ignored
git commit -m "Describe the change"
git push origin main
```

- **Fresh clone, first push:** set the remote once — `git remote add origin <repo-url>` — then push with
  `git push -u origin main`.
- **Never commit secrets.** `.env` is gitignored, so `MYSQL_PASSWORD`, `JWT_SECRET` and the admin password
  stay off GitHub. Keep real values in the host's env UI (or a server-side `.env` you never upload).
- **`dist/` is gitignored on purpose.** The built frontend is *regenerated* on the server — it is never
  committed, so a git clone never contains it. That's why every deploy runs `npm run build`.

### 2. Pick a deployment

| You want…                                    | Use this section                          |
| -------------------------------------------- | ----------------------------------------- |
| One cPanel app, frontend + backend together  | “Hosting on cPanel” (single app)          |
| Frontend and backend on different domains    | “Hosting the frontend and backend separately” |

### 3. Ship a new version (cPanel, either setup)

1. Push your changes: `git push origin main`.
2. On the server, open **Terminal** in the app directory and run:

   ```bash
   git pull origin main
   npm install        # pick up any new dependencies
   npm run build      # regenerate dist/ (required — dist/ is gitignored)
   ```

3. cPanel → **Setup Node.js App** → **Restart** the app.
4. Hard-refresh the frontend (Ctrl/Cmd + Shift + R) to drop the old cached bundle.

The loop is always: **change → push → pull → install → build → restart.**

> If you deploy by uploading a zip instead of git, the same rules apply: extract, `npm install`,
> `npm run build`, restart — and re-upload on every change.

### Deploy checklist

- [ ] `git status` is clean after pushing — nothing important was left unstaged
- [ ] `.env` is **not** in the repo; secrets live in the host's env UI or a server-side `.env`
- [ ] After every `git pull` on the server you re-ran `npm install` + `npm run build`
- [ ] Single-app setup: `dist/` exists in the app root (missing it = blank page / 502)
- [ ] Separate setup: frontend built with `VITE_API_URL`, backend has `CORS_ORIGIN`, both URLs HTTPS
- [ ] Node app restarted, browser hard-refreshed

---

## Security notes

- SQL is fully parameterized; message content is rendered as text (React escapes HTML).
- Passwords hashed with **bcrypt (cost 12)**; sessions are JWTs (30d) carrying the **role** in an
  **httpOnly** cookie; admin routes are role-gated server-side.
- Rate limits on registration (10/hour/IP), login (12/15min), message sending (60/min/IP) and the
  payment endpoint (5/10min/IP).
- Per-server send cooldown is enforced server-side, not just in the UI (0 = disabled).
- Edit/delete is ownership-checked server-side — you can only touch your own messages unless you're admin.
- Server management (rename, visibility, welcome text, delete) is owner-or-admin only; **only admins
  can broadcast a server to everyone** (`visibility: all`).
- Card numbers & CVVs from the checkout are stored **only as SHA-256 hashes** (last-4 kept for
  support). The plan/amount come from a server-side whitelist — the client never sets a price.
- IPs are logged for abuse prevention; tracking data is visible **only to the admin** (admin console →
  Footprints).
