# Sypher — anonymous voice & text rooms

A realtime community app: drop in as a **guest** (or stay *Anon*), pick a display name, browse public
rooms or open an invite link, send **text, emoji, GIFs, images, files and voice notes**, and join live
**anonymous voice rooms**. No email, no phone — just a name (or none).

> 👑 The bar at the bottom is **Sypher+** — a membership checkout (`/pay`). Pick a plan, enter any card
> details, get an invoice-style receipt. Card fields are stored only as hashes; nothing is ever charged.

> 🎨 The design is **flat — no gradients** — and fully themeable: `/settings` has 6 themes (including
> **AMOLED**, pure black for OLED screens), body + display **Google Fonts** (Inter, Manrope, Space
> Grotesk, Fraunces, Bebas Neue…), all applied live and saved to your device.

> 📖 Developers: the app ships an in-app **docs site at `/docs`** (repo map, run/deploy guides, API
> reference, how to extend) — this README mirrors it.

---

## Features

- **Guest chat, zero signup** — send messages instantly as *Anon* or with a display name
- **One account system** — users and admins share the same registration/login; admins are users with
  the `admin` **role** (bootstrap via `ADMIN_USERNAME` / `ADMIN_PASSWORD`)
- **Create your own server** — logged-in users create servers with a **link-only** or **public**
  visibility, share the invite link (`/s/<uuid>`), rename, change the cooldown, set a **welcome
  message**, or delete it later
- **Three visibility levels** — `link` (invite only), `public` (in the directory), or `all` (**admin
  only**: shown in every visitor's sidebar)
- **Public directory** — public/broadcast servers are listed for everyone to browse and join with one click
- **Realtime** — WebSockets push new/edit/deleted messages, **"X people are typing…"**, and online counts
- **Reply & edit** — reply to any message (quoted), edit your own, delete your own
- **Emoji & GIFs** — a composer picker: emoji from `emoji-picker-react`, GIF search via Giphy
  (set `VITE_GIPHY_API_KEY`); picked GIFs are downloaded and uploaded like any media
- **Images & files** — attach anything; **images are re-compressed on the client** (canvas → WebP,
  downscaled to 1600px) before upload. Everything lands in `UPLOAD_DIR` or `./uploads` with random UUID
  names and is served immutably. Deleting a message deletes its file.
- **Voice notes** — tap the mic to record up to 60s (MediaRecorder, webm/opus), upload and play inline
- **Anonymous voice rooms** — a **WebRTC mesh** over the socket: join a channel's voice room with the
  headphones button, talk with whoever's there, mute anytime. Media never touches the server.
- **Direct messages** — logged-in users message each other privately; threads are **encrypted at rest**
  and delivered in realtime (`dm:new` over the socket). DMs button in the top bar.
- **Badges** — senders carry a badge: `OWNER`, `ADMIN`, `USER`, `ANON`/`GUEST`; set your own custom
  badge (≤24 chars) from `/settings` — e.g. `BOSS`
- **Custom invite links** — give your server a memorable `/c/<slug>` link (create or edit a server)
- **Encryption at rest** — every channel & DM message is AES-256-GCM encrypted before hitting MySQL
  (`server/crypto.mjs`); the key derives from `ENCRYPTION_KEY` (or `JWT_SECRET`) — rotating `JWT_SECRET` alone won't lose history if you set a dedicated key
- **Admin powers** — full-page role-gated console at `/admin` (left rail + tabs): stats, create/rename/
  delete servers & channels, per-server cooldown, delete *any* message, payments + visitor footprints
- **Settings** — `/settings`: 6 themes (Ember, Ocean, Mint, Sakura, **AMOLED**, Paper), body + display
  fonts, live preview, saved to your device and applied before first paint
- **Developer docs** — `/docs`: repo map, env reference, auth/security explainer, storage guide, API
  reference, deploy guide, and "how to extend" recipes
- **Graceful degradation** — if the backend is unreachable the frontend still renders with a clear
  "Backend inactive" banner

## Tech stack

| Layer    | Tech                                                                       |
| -------- | -------------------------------------------------------------------------- |
| Frontend | React 18, TypeScript, Vite, **TanStack Router + TanStack Query**, Tailwind |
| Backend  | Node.js, Express, `ws` WebSockets (plain ESM `.mjs`, zero build step)      |
| Database | MySQL (`mysql2`) — auto-migrated on boot, with an in-memory demo fallback  |
| Storage  | `UPLOAD_DIR` (your cPanel **webdisk**) or `./uploads` — client-compressed |
| Security | Helmet, express-rate-limit, bcrypt(12), JWT httpOnly cookies, **double-submit CSRF**, AES-256-GCM at-rest encryption, parameterized SQL |

The whole codebase was migrated to the **TanStack** data layer: every fetch is a `useQuery`, every
write is a `useMutation` (`src/lib/hooks.ts`), routing is a typed route tree (`src/router.tsx`), and
WebSocket events write straight into the query cache — no duplicate state.

---

## Quick start (local dev)

```bash
npm install        # or: bun install / pnpm install
cp env.example .env    # fill in MYSQL_*, JWT_SECRET, admin creds (all optional for demo mode)
npm run dev        # Vite on :3000, API+WS on :3001 (proxied)
```

- Frontend: `http://localhost:3000` → you land directly in the first broadcast room.
- No MySQL? The server runs a **persistent in-memory demo store** (`data/db.json`, gitignored) — perfect
  for trying everything without a database. `/api/health` reports `"db": "mysql"` or `"db": "memory"`.
- MySQL reachable? Tables are **created automatically on boot** (`server/schema.sql` + `ALTER`s in
  `server/db/index.mjs`).
- Admin login is the **same login form** — the account created from `ADMIN_USERNAME`/`ADMIN_PASSWORD`
  just carries `role=admin`.

### Environment variables

| Variable                | Required | Purpose                                                                      |
| ----------------------- | -------- | ---------------------------------------------------------------------------- |
| `MYSQL_HOST`            | prod     | MySQL host (cPanel: usually `localhost`).                                    |
| `MYSQL_PORT`            | optional | MySQL port (default `3306`).                                                 |
| `MYSQL_USER`            | prod     | MySQL user.                                                                  |
| `MYSQL_PASSWORD`        | prod     | MySQL password.                                                              |
| `MYSQL_DATABASE`        | prod     | MySQL database name.                                                         |
| `MYSQL_SSL`             | optional | `true` if your host requires TLS.                                            |
| `DATABASE_URL`          | alt      | A single `mysql://` URL instead of the five `MYSQL_*` fields.                |
| `JWT_SECRET`            | prod     | Signs session tokens. Generate: `openssl rand -hex 48`.                      |
| `ENCRYPTION_KEY`        | optional | Separate key for at-rest message encryption (falls back to `JWT_SECRET`). Set it so rotating `JWT_SECRET` doesn't lose message history. |
| `ADMIN_USERNAME`        | prod     | Bootstrap admin user (role `admin`, created on first boot).                  |
| `ADMIN_PASSWORD`        | prod     | Bootstrap admin password. Make it strong.                                    |
| `UPLOAD_DIR`            | optional | Media storage. **Point it at your cPanel webdisk** (e.g. `/home/you/webdisk/uploads`). Defaults to `./uploads`. |
| `MAX_UPLOAD_MB`         | optional | Per-file upload cap (default `8`).                                           |
| `PORT`                  | host     | Injected by the host (cPanel / Freebuff).                                    |
| `BACKEND_PORT`          | optional | Overrides the backend port (dev uses `PORT + 1` automatically).              |
| `CORS_ORIGIN`           | separate | Comma-separated frontend origins when hosting frontend/backend apart, or `*`. |
| `COOKIE_SECURE`         | optional | `false` only if the backend URL is plain http.                               |
| `VITE_API_URL`          | separate | Frontend-only (build time). Base URL of the API. Unset → same origin.        |
| `VITE_WS_URL`           | optional | Frontend-only. WS URL; derived from `VITE_API_URL` if unset.                 |
| `VITE_GIPHY_API_KEY`    | optional | Frontend-only. Enables **GIF search** in the composer.                       |
| `VITE_STUN_URL`         | optional | Voice chat STUN server (defaults to Google's public STUN).                   |
| `VITE_TURN_URL`/`USERNAME`/`CREDENTIAL` | optional | TURN for hard NATs (free tiers: Twilio, Cloudflare).        |
| `DB_MODE=memory`        | test     | Forces the in-memory store even when MySQL is configured (used by tests).    |

`VITE_*` vars are inlined into the browser bundle at **build time** — they are public values, never
secrets.

### Scripts

| Command            | What it does                                                    |
| ------------------ | --------------------------------------------------------------- |
| `npm run dev`      | Vite dev server + Express/WS backend together (concurrently)    |
| `npm run dev:web`  | Frontend only (Vite)                                            |
| `npm run dev:api`  | Backend only (Express + WS)                                     |
| `npm run build`    | Builds the frontend into `dist/`                                |
| `npm start`        | Production: serves `dist/` **and** the API/WS from one Express process |
| `npm run typecheck`| `tsc -b --noEmit` (strict)                                      |
| `npm run smoke`    | Integration suite (94 checks: auth, CSRF, CRUD, cooldowns, CORS, WS, voice, badges, slugs, DMs, encryption round-trip…). Boots an isolated in-memory server. |
| `npm run smoke` + `node scripts/check-persist.mjs` | Extra: demo-mode persistence across restarts |

---

## Storage: webdisk vs `./uploads`

`server/routes/upload.mjs` resolves storage in this order:

1. **`UPLOAD_DIR` env** — point this at your cPanel **webdisk** mount (e.g. `/home/you/webdisk/uploads`).
   Files live on the network drive, not the app's disk, so they survive app re-deploys and don't eat
   your Node app's quota.
2. **`./uploads`** (repo root) — the zero-config default. Works everywhere.

Compression philosophy: **images are re-encoded on the client** (`src/lib/media.ts` — canvas → WebP,
max 1600px, quality 0.8). No `sharp`/native libs on the server, which keeps cPanel installs trivial.
The server's job is validation only: 8 MB cap, MIME allowlist, random UUID filenames, immutable +
long-cached serving. Voice notes (webm/opus) and GIFs upload as-is.

---

## Hosting for free

You have three good options, cheapest first.

### Option A — Netlify / Vercel (frontend) + Render/Railway (backend) — 💯 free

| Piece    | Where                                                        | Cost   |
| -------- | ------------------------------------------------------------ | ------ |
| Frontend | **Netlify** or **Vercel** (deploy `dist/`; also free hosting for the API on some tiers) | Free   |
| Backend  | **Render** / **Railway** free tier (Node service, start `npm start`) or **Fly.io** free allowance | Free   |
| Database | MySQL anywhere — your own cPanel, or free tiers (aiven.io, Railway, Clever Cloud) | Free   |
| Storage  | Backend's disk via `UPLOAD_DIR` (free tiers include ~500 MB on Render) | Free   |

Steps:

1. **Backend:** push the repo to GitHub → Render/Railway → "New Web Service" → build `npm install`,
   start `npm start`. Env vars: `PORT` (host sets it), `JWT_SECRET`, `MYSQL_*` or `DATABASE_URL`,
   `ADMIN_USERNAME/PASSWORD`, `UPLOAD_DIR`, and `CORS_ORIGIN=https://your-frontend.netlify.app`.
2. **Frontend:** Netlify → "Add new site" → "Import from Git" → build `npm run build`, output `dist`.
   Set build env `VITE_API_URL=https://your-backend.onrender.com`. Add the SPA redirect
   (Netlify `_redirects`: `/* /index.html 200`; Vercel `vercel.json` rewrites) so invite links work.
3. Done. Both URLs are HTTPS, so cookies flow with `SameSite=None`.

### Option B — cPanel single app (frontend + backend + MySQL in one) — free with hosting

1. Upload the repo (or git-clone it) to e.g. `~/repositories/sypher`; run `npm install && npm run build`
   (or build locally and upload `dist/`).
2. **Setup Node.js App** → create application:
   - Application root: `~/repositories/sypher`
   - Application startup file: `server/index.mjs`
   - Node.js version: 18.x or 20.x (LTS)
3. **Environment variables** in the Node app UI: `NODE_ENV=production`, `MYSQL_HOST=localhost`,
   `MYSQL_USER/PASSWORD/DATABASE`, `JWT_SECRET`, `ADMIN_USERNAME/PASSWORD`, `UPLOAD_DIR=/home/you/webdisk/uploads`.
4. **MySQL Databases**: create a DB + user, grant ALL PRIVILEGES. The schema auto-creates on first boot.
5. Restart the app. It serves `dist/` + the API from one process — your URL just works.
6. Sanity: `cd ~/repositories/sypher && node scripts/cpanel-check.mjs` prints PASS/FAIL for Node
   version, `dist/`, env vars (without values), port, and MySQL connectivity.

> The server binds `PORT` when it sees `dist/` or `NODE_ENV=production` — a missing `dist/` is the
> #1 cause of cPanel 502s.

### Option C — cPanel: separate static frontend + Node backend

Frontend (`dist/` contents) goes to any web root; backend lives in a Node app with `CORS_ORIGIN` set
to the frontend URL and built with `VITE_API_URL=https://api.yourdomain.com`. Full walkthrough in the
in-app docs (`/docs` → Deploy for free) and below in "Separate hosting".

### Separate hosting checklist

- [ ] Frontend built **with** `VITE_API_URL` (check the bundle for `https://…`)
- [ ] Backend has `CORS_ORIGIN` set to the exact frontend origin (no trailing slash)
- [ ] Both URLs HTTPS (cookies become `SameSite=None; Secure`)
- [ ] `curl -I -H "Origin: https://your-frontend" https://api.yourdomain.com/api/health` shows `Access-Control-Allow-Origin` matching your frontend
- [ ] SPA redirect rule added (`/* /index.html 200`)

---

## Security notes

- **SQL is fully parameterized**; message content renders as text (React escapes HTML).
- **Passwords hashed with bcrypt cost 12**; sessions are 30-day **JWTs in httpOnly cookies**
  (`SameSite=Lax` same-origin, `SameSite=None; Secure` cross-origin), role included — admins are
  gated server-side.
- **CSRF (double-submit)**: each session mints a token stored *inside* the JWT and mirrored in a
  readable cookie; state-changing requests must echo it in `X-CSRF-Token`
  (`src/lib/api/client.ts` does this automatically; guard in `server/routes/helpers.mjs`).
- **Rate limits**: register 10/hour · login 12/15min · messages 60/min · payments 5/10min ·
  uploads 30/10min, plus a per-server per-session send cooldown enforced server-side.
- **Uploads**: size cap, MIME allowlist, UUID filenames (never the client's), immutable serving,
  path-traversal-proof deletion, files removed when their message is deleted.
- **Payments**: amounts come from a server-side plan whitelist; card numbers/CVVs stored only as
  SHA-256 hashes (last-4 kept for support).
- **Hardening**: helmet headers, `x-powered-by` disabled, ownership checks on every mutation,
  UUID/format validation on all ids, IPs hashed for abuse prevention, tracking visible only to admins.

---

## Project structure (where everything lives)

```
server/            Express API + WS hub (plain ESM .mjs, no build step)
  index.mjs        entry: port rules, helmet, CORS, static dist/, bootstrap admin
  auth.mjs         bcrypt + JWT sessions + CSRF token minting
  crypto.mjs       AES-256-GCM at-rest encryption (key from JWT_SECRET)
  ws.mjs           realtime hub: channels, presence, typing, voice rooms, dm:new
  schema.sql       MySQL schema (auto-applied on boot)
  db/              data layer: index (pool/store/migrations) + domain modules
                   (users, servers, channels, messages, dms, payments, stats)
  routes/          API routers: auth, servers, messages, dms, payments,
                   tracking, admin, upload + helpers (validation, rate, csrf)
  geo.mjs          visitor geo lookup (optional)
src/               React frontend (Vite)
  router.tsx       TanStack Router route tree
  main.tsx         entry: QueryClient + Router providers, theme init
  lib/
    api/           REST client modules (client.ts = base + CSRF + guest id)
    hooks.ts       TanStack Query layer — ALL queries & mutations
    query.ts       the app-wide QueryClient
    socket.ts      ws client (auto-reconnect, guest id via ?gid=)
    store.tsx      app context (health, user, name) backed by the query cache
    theme.ts       themes + Google Fonts, applied before first paint
    media.ts       client-side image compression + voice recording
    voice.ts       WebRTC mesh VoiceManager over the socket
    format.ts      time/names/avatars (flat solid colors — no gradients)
    types.ts       shared API types
  pages/           ChatPage, PayPage, AdminPage, DocsPage, SettingsPage
  components/      TopBar, ChannelSidebar, MessageInput/Item, VoicePanel,
                   Onboarding, JoinInfoScreen, modals/, ui/ (Radix primitives)
scripts/           smoke.mjs (integration tests), cpanel-check.mjs, check-persist.mjs
```

Every file carries a header comment explaining its role. The in-app **docs site (`/docs`)** has a
section-by-section guide: repo map, run guide, env reference, auth/security deep-dive, storage & media,
voice chat architecture, theming (with a "add a theme" recipe), deploy guide, full API reference, and
"extending Sypher" recipes (add an endpoint / a frontend feature / a DB column).

---

## Deploy & push (release workflow)

1. `git status` → `git add` → `git commit` → `git push origin main` (`.env` and `data/` are gitignored;
   secrets stay in the host's env UI).
2. **cPanel:** `git pull` → `npm install` → `npm run build` (dist is gitignored and regenerated) → restart the Node app.
3. **Netlify/Vercel:** push to GitHub; the site auto-builds.

The loop is always: **change → push → pull → install → build → restart** (cPanel) or just **push** (Netlify/Vercel).

> ⚠️ Session cookie names changed to `sypher_user`/`sypher_guest` on this branch — anyone holding an old
> `nefonym_*` session cookie is silently logged out after a deploy (they just log in again). Expected on a rebrand.

> This repo uses branch `tanstack-migration` for the TanStack + Sypher work.
