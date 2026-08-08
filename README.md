# Sypher — anonymous voice & text rooms

Sypher is an anonymous real-time community app. Guests can join by invite link or browse the
public directory and start talking instantly; accounts (open registration) add cross-device
synced servers and the ability to create rooms.

**No email. No phone. Just a name — or none.**

- 💬 Real-time text chat with presence, typing indicators, replies, edits, deletes
- 😀 Emoji picker + 🔎 GIF search (Giphy — add `VITE_GIPHY_API_KEY`)
- 🖼 Files & images (images re-compressed client-side to WebP before upload), 📢 voice notes
- 🎙 **Live anonymous voice rooms** — WebRTC mesh signaled over the WebSocket (no media through the server)
- 🗂 Three visibility tiers: **link** (invite only), **public** (directory), **all** (admin broadcast)
- 🔑 One login for everyone — admins are users with `role="admin"`
- 🎨 Flat, themeable design: 6 built-in themes incl. **AMOLED**, any Google Font, saved per device
- 📱 Responsive web + `flutter/` Material 3 mobile/desktop client on the same backend

## Stack

| Layer | Tech |
| --- | --- |
| Frontend | React 18 · Vite · TypeScript · **TanStack Router + Query** · Tailwind · Radix/shadcn-style primitives |
| Backend | Node 18+ · Express (ESM, no build step) · `ws` WebSocket hub |
| Database | MySQL (mysql2, schema auto-migrates on boot) or persistent in-memory demo store (`data/db.json`) |
| Storage | `UPLOAD_DIR` (your cPanel **webdisk**) or `./uploads` |
| Clients | `flutter/` — Material 3, same REST + WS backend |

## Quick start

```bash
npm install            # or bun install

# optional — copy env.example → .env.local and edit:
#   ADMIN_USERNAME=admin
#   ADMIN_PASSWORD=change-me
#   VITE_GIPHY_API_KEY=...        # GIF search
#   MYSQL_HOST / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE

npm run dev            # Vite :3000 · API + WS :3001 (proxied)
npm run build          # production bundle → dist/
npm start              # serve dist/ + API on $PORT (cPanel-friendly)
npm run smoke          # integration tests
```

Open http://localhost:3000 — the first-visit onboarding walks you through it. The admin logs in
through the normal login form (admins are just users with the admin role).

## Environment variables

See the [docs site](/docs#env) (run locally: `npm run dev` → http://localhost:3000/docs) or
`env.example`. The essentials:

- `JWT_SECRET` — **set this in production** (signs sessions; changing it logs everyone out)
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` — bootstrap the admin user on first boot
- `MYSQL_HOST` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE` — MySQL (or `DATABASE_URL`)
- `UPLOAD_DIR` — media storage (default `./uploads`); point at a webdisk mount to keep files off app disk
- `VITE_API_URL` / `VITE_WS_URL` — when hosting the frontend apart from the API
- `CORS_ORIGIN` — allowed frontend origins (separate hosting)
- `VITE_GIPHY_API_KEY` — enables GIF search
- `VITE_STUN_URL` / `VITE_TURN_URL` + credentials — voice chat ICE servers

## Repository layout

```
server/            Express API + WS hub (plain .mjs)
  index.mjs        entry · port rules · helmet/CORS · serves dist/ · bootstrap admin
  auth.mjs         bcrypt + JWT sessions + CSRF tokens
  ws.mjs           realtime: channels, presence, typing, voice rooms + signal relay
  schema.sql       MySQL schema (auto-applied on boot)
  db/              data layer — index (pool/store/migrations) + domain modules
  routes/          auth · servers · messages · payments · tracking · admin · upload + helpers
src/               React frontend
  router.tsx       TanStack Router tree   main.tsx · query.ts · hooks.ts (Query layer)
  lib/api/         REST client modules    lib/store.tsx · socket.ts · theme.ts · media.ts · voice.ts
  pages/           ChatPage · PayPage · AdminPage · DocsPage · SettingsPage
  components/      TopBar · ChannelSidebar · MessageInput/Item · VoicePanel · modals/ · ui/
scripts/           smoke.mjs (integration tests) · cpanel-check.mjs · check-persist.mjs
flutter/           Material 3 mobile/desktop client (same backend)
uploads/           default media storage (gitignored)
```

## Deploy for free

**cPanel (single server, simplest)** — see `node scripts/cpanel-check.mjs` for a diagnosis:

1. Upload the repo (Git Version Control or file manager) to e.g. `~/repositories/sypher`.
2. `npm install` + `npm run build` (or build locally and upload `dist/`).
3. Node.js app (Passenger): app root = repo, startup file = `server/index.mjs`, Node 18+.
4. Env (cPanel Node env UI): `PORT`, `JWT_SECRET`, `MYSQL_*`, `ADMIN_USERNAME/PASSWORD`, `UPLOAD_DIR`.
5. Create the MySQL DB + user in cPanel — tables auto-create on first boot.
6. Webdisk: set `UPLOAD_DIR` to the mounted path (e.g. `/home/you/webdisk/uploads`).

**Netlify / Vercel (frontend) + a free always-on API** (Railway, Render, Fly, or a $5 VPS):

- Frontend: build with `VITE_API_URL` + `VITE_WS_URL` set → deploy `dist/`.
- API: `npm start` with `PORT`, `JWT_SECRET`, `MYSQL_*`, `UPLOAD_DIR`, and `CORS_ORIGIN=<your frontend URL>`.

## Security

- Passwords: bcrypt cost 12 · Sessions: 30-day JWT in an **httpOnly cookie**
- **CSRF**: double-submit token (JWT-embedded + readable cookie + `X-CSRF-Token` header)
- Rate limits on register/login/messages/payments/uploads · per-server send cooldowns
- Server-side plan pricing (payment amounts never trusted from the client), hashed card data
- helmet, disabled `x-powered-by`, UUID/format validation, ownership checks on every mutation
- Uploads: MIME allowlist, size cap, random UUID filenames, immutable serving, deletion with the message

## Developer docs

The app ships a full docs site at **`/docs`** (Overview, Run locally, Env vars, Architecture,
Auth & security, Storage & media, Voice chat, Theming, Deploy, API reference, Flutter, Extending).

## Flutter clients

```bash
cd flutter
flutter pub get
flutter run --dart-define=API_BASE=http://localhost:3001   # or your deployed backend
```

Material 3 UI, same account system, same media endpoints, realtime via the WebSocket.
See `flutter/README.md`.
