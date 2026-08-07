# Nefonym — the anonymous club

A **PERN** (PostgreSQL · Express · React · Node) realtime chat app with a Discord-inspired UI — but no
account required. Anyone can drop in, pick a name (or stay **Anon**), and start talking. The admin gets
full control: multiple servers, channels, per-server message cooldowns, moderation powers, and a paper
trail of everything the site logs.

> 💸 Yes, that golden bar at the bottom is a **joke payment page** — “Pay $999 to join the club”. No money
> is ever charged; the submitted fields are logged (hashed) so the admin can laugh at them later.

---

## Features

- **No signup chat** — guests send messages instantly as *Anon* or with a chosen display name
- **Discord-style layout** — server rail, channel sidebar, chat, member presence panel
- **Realtime** — WebSockets push new/edit/deleted messages, **“X people are typing…**” indicators and
  online member counts instantly
- **Reply & edit** — reply to any message (quoted), edit your own, delete your own
- **Admin powers** — admin login, create/rename/delete servers & channels, set a **per-server cooldown**
  (default 5s) and char limit is fixed at **4000 chars**, delete *any* message
- **Tracking** — every session logs IP, approximate geo-location, browser/device and page visits. Guests
  see only *their own* footprint; admins see everything
- **Joke payment** — always-visible “Pay $999 to join the club” ad → fake checkout → fake success. Fields
  are logged server-side (card/CVV stored only as SHA-256 hashes, last-4 only)
- **Graceful degradation** — if the backend is unreachable, the frontend still renders and shows a clear
  “Backend inactive” banner instead of a blank page

## Tech stack

| Layer    | Tech                                                        |
| -------- | ----------------------------------------------------------- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Framer Motion      |
| Backend  | Node.js, Express, `ws` WebSockets                            |
| Database | PostgreSQL (`pg`) — with an automatic in-memory fallback     |
| Security | Helmet, express-rate-limit, bcrypt, JWT httpOnly cookies, parameterized SQL |

---

## Quick start (local dev)

```bash
npm install        # or: bun install
cp env.example .env   # fill in DATABASE_URL, JWT_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD
npm run dev        # Vite on :5173, API+WS on :5174 (proxied)
```

- Frontend: `http://localhost:5173`
- If `DATABASE_URL` is missing/unreachable the server falls back to an **in-memory store** (demo mode —
  everything works, but data resets on restart).

### Environment variables

| Variable          | Required | Purpose                                                                 |
| ----------------- | -------- | ----------------------------------------------------------------------- |
| `DATABASE_URL`    | prod     | PostgreSQL connection string. Omit → in-memory demo mode.               |
| `JWT_SECRET`      | prod     | Secret for admin session tokens. Generate: `openssl rand -hex 48`.      |
| `ADMIN_USERNAME`  | yes*     | Bootstrap admin username (created on first boot if the table is empty). |
| `ADMIN_PASSWORD`  | yes*     | Bootstrap admin password. Make it strong.                               |
| `PORT`            | host     | Injected by the host (cPanel / Freebuff). Production binds here.        |
| `BACKEND_PORT`    | optional | Overrides the backend port (dev uses `PORT + 1` automatically).         |

\* Without admin credentials you cannot log in to the admin console.

---

## Scripts

| Command            | What it does                                            |
| ------------------ | ------------------------------------------------------- |
| `npm run dev`      | Vite dev server + Express/WS backend together (concurrently) |
| `npm run build`    | Builds the frontend into `dist/`                        |
| `npm start`        | Production: serves `dist/` **and** the API/WS from one Express process |

---

## Hosting on cPanel (Node.js app + PostgreSQL)

cPanel runs Node apps through **“Setup Node.js App”** (Passenger). Steps:

### 1. Prepare the code

1. Push this repo to your git host and clone it into the hosting account (or upload a zip and extract it
   into, e.g., `public_html/nefonym` or `nodeapp/nefonym`).
2. On your machine (or any Node machine), build the frontend **before** uploading — or run the build on
   the server after `npm install`:

   ```bash
   npm install
   npm run build        # creates dist/
   ```

   Upload everything **including `dist/`** and `node_modules/` (or run `npm install` inside the app dir
   via **Terminal** in cPanel).

### 2. Create the PostgreSQL database

1. cPanel → **PostgreSQL Databases**.
2. Create a database (e.g. `cpaneluser_nefonym`) and a user (e.g. `cpaneluser_nfuser`).
3. Add the user to the database and **grant ALL PRIVILEGES**.
4. Note the connection string:

   ```
   postgresql://cpaneluser_nfuser:PASSWORD@localhost:5432/cpaneluser_nefonym
   ```

   > The schema (tables) is created **automatically** the first time the app boots with a valid
   > `DATABASE_URL` — no manual import needed.

### 3. Register the Node.js app

1. cPanel → **Setup Node.js App** → **Create Application**.
2. Example settings:
   - **Node.js version:** 18.x or 20.x (LTS)
   - **Application root:** `nefonym` (or wherever you uploaded it)
   - **Application URL:** your subdomain/domain
   - **Application startup file:** `server/index.mjs`  ← must point at the server entry
3. In the **Environment variables** section add:

   | Key              | Value                                                                 |
   | ---------------- | --------------------------------------------------------------------- |
   | `NODE_ENV`       | `production`                                                          |
   | `DATABASE_URL`   | `postgresql://cpaneluser_nfuser:PASSWORD@localhost:5432/cpaneluser_nefonym` |
   | `JWT_SECRET`     | a long random string (`openssl rand -hex 48`)                         |
   | `ADMIN_USERNAME` | your admin username                                                   |
   | `ADMIN_PASSWORD` | a strong admin password                                               |

   (Alternatively drop a `.env` file in the app root with the same keys — the server loads it via dotenv.)

4. Click **Create** / **Restart**.
5. If you want to run it via the cPanel application manager entry point: the app serves the built
   `dist/` **and** the API from the same process, so the URL is exactly `https://your-app-url` — no extra
   port or path.

### 4. First login

1. Open your app URL → click **Admin** (or go to `/admin`).
2. Log in with the `ADMIN_USERNAME` / `ADMIN_PASSWORD` you set.
3. Create a **server**, then a **channel**, and start talking. The joke ad is always visible; `/pay` is
   the fake checkout; `/me` is your footprint.

### Troubleshooting (cPanel)

- **Blank page / 502:** make sure `server/index.mjs` is the startup file and that `npm run build` output
  (`dist/`) exists in the app root.
- **“PostgreSQL unavailable — using in-memory demo store”** in the app logs: the `DATABASE_URL` is wrong,
  or the DB user lacks privileges. Fix and restart the app.
- **Ports:** cPanel/Passenger injects `PORT` automatically — don’t set it manually unless you know what
  you’re doing.
- **HTTPS:** if your site is behind http (not https), admin cookies still work (sameSite=lax); prefer
  HTTPS on the URL for security.

---

## Security notes

- SQL is fully parameterized; message content is rendered as text (React escapes HTML).
- Passwords hashed with bcrypt; admin sessions are JWTs in **httpOnly** cookies (12h expiry).
- Rate limits on login (12/15min), message sending (60/min/IP) and the payment endpoint (5/10min/IP).
- Per-server send cooldown is enforced server-side, not just in the UI.
- Edit/delete is ownership-checked server-side — you can only touch your own messages unless you’re admin.
- Card numbers & CVVs from the joke checkout are stored **only as SHA-256 hashes** (last-4 kept for the
  laugh). This is a joke page; real payments would need a real processor.
- IPs are logged for abuse prevention; guests can review their own data at `/me`.
