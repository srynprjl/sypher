# Sypher

Sypher is a realtime anonymous chat application with text, images, files, voice notes and live voice rooms. Anyone can join a room instantly without an account, or create a free account to keep their servers synced across devices. All message content is encrypted at rest.

- **Frontend:** React 19 + TypeScript + TanStack Start (SSR + file-based routes), TanStack Query, Tailwind CSS
- **Mobile/desktop client:** Flutter (Android / Linux / Windows) in `flutter/`, same backend
- **Backend:** Node.js + Express + WebSocket hub (plain ESM, no build step; proxied by the SSR server in production, ported into Start/Nitro over time)
- **Database:** MySQL (auto-migrated on boot) with an in-memory fallback for demo mode
- **Storage:** local `./uploads` directory, or any path via `UPLOAD_DIR` (e.g. a cPanel webdisk)
- **Security:** bcrypt password hashing, httpOnly JWT sessions, double-submit CSRF, rate limiting, AES-256-GCM encryption for stored messages

---

## Features

- Instant guest access: join and message as Anon or with any display name, no signup
- One account system: users and admins share the same login; admins carry a `role`
- Create servers with link-only, public, or broadcast visibility; share a custom invite link (`/c/your-slug`)
- Realtime messaging with typing indicators, presence counts, replies, edits and deletes
- Emoji picker and GIF search (Giphy key optional)
- Image and file attachments, client-side compressed before upload
- Voice notes up to 60 seconds, played inline
- Anonymous voice & video rooms: WebRTC mesh signaled over the WebSocket, media never touches the server
- Direct messages between logged-in users, encrypted at rest, delivered in realtime
- Sender badges (`OWNER`, `ADMIN`, `USER`, `ANON`, `GUEST`) with optional custom badges
- Six themes including AMOLED, plus Google Fonts choices, persisted per device
- Full-page admin console: servers, channels, message moderation, visitor stats
- In-app developer documentation at `/docs`

---

## Quick start

Requirements: Node.js 20.19+ and [bun](https://bun.sh) (or npm).

```bash
bun install
cp env.example .env        # optional: fill in MySQL + secrets
bun run dev
```

- Frontend: http://localhost:3000
- API + WebSocket: http://localhost:3001 (proxied by Vite)
- Health check: `curl http://localhost:3001/api/health`

Without MySQL configured the server runs in **demo mode** using an in-memory store persisted to `data/db.json` (gitignored). With MySQL configured, tables are created automatically on boot.

The admin account is created on first boot from `ADMIN_USERNAME` / `ADMIN_PASSWORD` and logs in through the normal login form.

### Common commands

```bash
bun run dev          # dev server (frontend + backend)
bun run build        # production bundle into dist/
bun run start        # production: SSR server + proxied Express API (one process)
bun run typecheck    # strict TypeScript check
bun run smoke        # integration test suite (90 checks, isolated in-memory server)
bun run share        # start the app AND open a public Cloudflare tunnel
bun run tunnel       # share the local UI on a public Cloudflare URL
```

### Share the local UI (Cloudflare Tunnel)

One command (starts the app, waits until it is up, then opens the tunnel):

```bash
bun run share        # prints https://<random>.trycloudflare.com; Ctrl+C stops both
```

Or use two terminals:

```bash
bun run dev          # terminal 1: app on http://localhost:3000
bun run tunnel       # terminal 2: prints https://<random>.trycloudflare.com
```

Open the printed URL and share it. No Cloudflare account is needed for a quick tunnel. If `cloudflared` is not installed, the script downloads it once to `.bin/` (gitignored). The tunnel forwards the whole app (SSR page, `/api` and `/ws`), so realtime chat and voice work through it.

- `TUNNEL_PORT=3000` — local port to expose (default `PORT` or 3000; works for `bun run start` too).
- `CLOUDFLARE_TUNNEL_TOKEN=...` — run a named tunnel with a stable hostname from the Cloudflare Zero Trust dashboard (Networks → Tunnels).
- `CLOUDFLARED_BIN=/path/to/cloudflared` — use an existing binary.

A `Makefile` mirrors these (`make dev`, `make check`, `make test-env`, ...). A Nix dev shell is available via `nix develop` (`flake.nix`).

---

## Configuration

Copy `env.example` to `.env`. Key variables:

| Variable              | Required | Purpose                                                        |
| --------------------- | -------- | -------------------------------------------------------------- |
| `MYSQL_HOST`          | prod     | MySQL host (`localhost` on cPanel).                            |
| `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE` | prod | MySQL credentials.                        |
| `JWT_SECRET`          | prod     | Signs session tokens. Generate with `openssl rand -hex 48`.    |
| `ENCRYPTION_KEY`      | optional | Separate key for at-rest message encryption. Falls back to `JWT_SECRET`; set it so rotating `JWT_SECRET` never loses history. |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | prod | Bootstrap admin account.                            |
| `UPLOAD_DIR`          | optional | Media storage path. Defaults to `./uploads`.                  |
| `MAX_UPLOAD_MB`       | optional | Per-file upload cap (default 8).                               |
| `PORT` / `BACKEND_PORT` | host     | HTTP ports (injected by most hosts).                          |
| `CORS_ORIGIN`         | separate | Frontend origins when hosting frontend and backend apart.      |
| `VITE_API_URL` / `VITE_WS_URL` | separate | API/WS base URLs when hosted apart (build-time). |
| `VITE_GIPHY_API_KEY`  | optional | Enables GIF search.                                            |
| `TUNNEL_PORT`         | optional | Local port exposed by `bun run tunnel` (default 3000).         |
| `CLOUDFLARE_TUNNEL_TOKEN` | optional | Run a named Cloudflare tunnel instead of a quick tunnel.    |

Frontend-only `VITE_*` variables are inlined into the browser bundle at build time and must never hold secrets.

---

## Self-hosting

### Option A: Docker Compose (recommended)

The repository includes `docker-compose.yml` and a `Dockerfile` for a one-command self-hosted stack with MySQL.

```bash
cp env.example .env
# edit .env: set JWT_SECRET, ADMIN_PASSWORD, MYSQL_PASSWORD, and ideally MYSQL_ROOT_PASSWORD
docker compose up -d --build
```

The app is served on `http://localhost:3000` (override with `APP_PORT`). MySQL data and uploads live in named volumes and survive rebuilds. `make docker-up` / `make docker-down` are shortcuts. Set `MYSQL_ROOT_PASSWORD` to a strong value for any public-facing deployment (the default is only for local testing).

### Option B: cPanel

1. Upload or clone the repository (e.g. `~/repositories/sypher`), run `bun install && bun run build`.
2. Create a Node.js application: app root `~/repositories/sypher`, startup file `scripts/prod-server.mjs`, Node 20.19+.
3. Set environment variables in the Node app UI: `PORT`, `MYSQL_*`, `JWT_SECRET`, `ADMIN_USERNAME/PASSWORD`, `UPLOAD_DIR`.
4. Create a MySQL database and user in cPanel and grant privileges. Tables are created automatically on first boot.
5. Restart the app. It serves the SSR frontend, static assets and the API (and spawns the Express backend on `PORT+1`) from one process.
6. Sanity check: `node scripts/cpanel-check.mjs` prints PASS/FAIL for the environment.

### Option C: Node host (VPS, Railway, Render)

The app is SSR-first: the built `dist/` is not a static site (the client hydrates from the server-rendered HTML), so it needs a Node runtime host. Deploy the repo, run `bun install && bun run build && bun run start`, and set `PORT`, `MYSQL_*`, `JWT_SECRET`, `UPLOAD_DIR`. To host the frontend and backend apart, keep `bun run start` on the backend box and point a separately built `dist/` at it with `VITE_API_URL` / `VITE_WS_URL` + `CORS_ORIGIN` (both HTTPS so cross-site cookies work).

---

## Project layout

```
server/            Express API + WebSocket hub (plain ESM)
  index.mjs        entry: ports, helmet, CORS, static dist/, admin bootstrap
  auth.mjs         bcrypt + JWT sessions + CSRF token minting
  crypto.mjs       AES-256-GCM at-rest encryption
  ws.mjs           realtime hub: channels, presence, typing, voice rooms, DMs
  schema.sql       MySQL schema (auto-applied on boot)
  db/              data layer: MySQL pool + in-memory store + domain modules
  routes/          API routers: auth, servers, messages, dms, tracking, admin, upload
  geo.mjs          visitor geo lookup (optional)
src/               React 19 frontend (TanStack Start)
  router.tsx       router factory (file-based routes in src/routes/)
  client.tsx       client entry (hydration + theme init)
  ssr.tsx          server entry (createStartHandler)
  routes/          file-based routes: /, /s/$id, /c/$slug, /admin, /docs, /settings
  lib/             api/ (REST clients), hooks.ts (TanStack Query layer),
                   socket.ts (ws client), theme.ts, media.ts, voice.ts, types.ts
  pages/           ChatPage, AdminPage, DocsPage, SettingsPage
  components/      TopBar, ChannelSidebar, MessageInput/Item, VoicePanel, modals/, ui/
scripts/           prod-server.mjs (prod SSR+proxy), flatten-client.mjs (post-build),
                   smoke.mjs (integration tests), cpanel-check.mjs, check-persist.mjs
flutter/           Flutter client (Android/Linux/Windows) for the same backend
```

Every module has a header comment explaining its role. The in-app docs at `/docs` cover the API reference, environment variables, theming, and how to extend the app.

## Flutter client

`flutter/` is a Material 3 client for the same backend (login, server sidebar, realtime chat over `/ws`), targeting Android, Linux and Windows. All tasks are Makefile targets:

```bash
make flutter-run                 # desktop app (Linux) against :3001
make flutter-test                # unit/widget tests (offline-safe)
make test-env                    # backend + flutter tests in one go
make flutter-build-android       # APK (needs the Android SDK)
make flutter-build-linux         # Linux release bundle
make flutter-build-windows       # Windows release bundle (build on Windows)
```

`API_BASE` is compile-time (`--dart-define`), default `http://localhost:3001` — pass it per target, e.g. `make flutter-build-android API_BASE=https://api.yourdomain.com`. See `flutter/README.md` for details.

---

## Data, privacy and security notes

- Message content (channel and DM) is encrypted with AES-256-GCM before it reaches the database. This protects against database or backup leaks; it is not end-to-end encryption, since the server must serve history and moderation.
- Passwords are hashed with bcrypt (cost 12). Sessions are 30-day JWTs in httpOnly cookies with double-submit CSRF protection.
- Uploads are validated by size and MIME type, stored under random UUID names, served immutably, and deleted when their message is deleted.
- SQL is fully parameterized; user input is rendered as escaped text.
- IP addresses are hashed before storage; visitor tracking is visible to admins only.

---

## License

See the repository for license details. This project is provided as-is for self-hosting.
