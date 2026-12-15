// Sypher developer docs — an in-app docs site.
// Everything a developer needs: where each piece lives, how to run it, how to
// deploy it for free, and how to change/extend it. Keep this in sync when the
// architecture moves. Content is inline JSX so it type-checks with the app.
import { useState, type ReactNode } from "react";

interface DocSection {
  id: string;
  title: string;
  body: ReactNode;
}

const SECTIONS: DocSection[] = [
  {
    id: "overview",
    title: "Overview",
    body: (
      <>
        <p>
          <strong>Sypher</strong> is an anonymous voice &amp; text community app. Anyone can open the site, pick a
          display name (or stay Anon), browse public rooms, join by invite link, send text/emoji/GIFs, share compressed
          images and files, record voice notes, and join live anonymous voice rooms.
        </p>
        <p>
          Accounts are optional (open registration): guests use localStorage for their sidebar; logged-in users get their
          servers synced across devices, can create servers, and can message each other privately. Every message — channel
          or DM — is <strong>encrypted at rest</strong> (AES-256-GCM, key from <code>JWT_SECRET</code>), and senders carry
          a badge (<code>OWNER</code> / <code>ADMIN</code> / <code>USER</code> / <code>ANON</code> / <code>GUEST</code> or
          a custom badge you set in Settings). Servers can have a custom invite link (<code>/c/your-slug</code>).
        </p>
        <h3>Stack</h3>
        <ul>
          <li><strong>Frontend:</strong> React 19 + TanStack Start (SSR + file-based routes) + TanStack Query, Tailwind CSS + shadcn/ui-style Radix primitives.</li>
          <li><strong>Backend:</strong> Node + Express (ESM, zero build step) + a WebSocket hub (ws). The SSR server proxies <code>/api</code> + <code>/ws</code> to it in production.</li>
          <li><strong>Flutter:</strong> <code>flutter/</code> — Android/Linux/Windows client for the same API + WS protocol.</li>
          <li><strong>Database:</strong> MySQL (mysql2) with an automatic schema migration on boot, or a persistent in-memory demo store (data/db.json) when no DB is configured.</li>
          <li><strong>Storage:</strong> UPLOAD_DIR (your cPanel webdisk) or ./uploads for media.</li>
        </ul>
        <h3>Repo layout</h3>
        <pre>{`server/            Express API + WS hub (plain .mjs, no build step)
  index.mjs       entry: port rules, helmet, CORS, bootstrap admin
  auth.mjs        bcrypt + JWT sessions + CSRF token minting
  crypto.mjs      AES-256-GCM at-rest encryption for message content
  ws.mjs          realtime hub: channels, presence, typing, voice rooms, dm:new
  schema.sql      MySQL schema (auto-applied on boot)
  db/             data layer: index (pool/store/migrations) + domain modules
                  (users, servers, channels, messages, dms, stats)
  routes/         API routers: auth, servers, messages, dms, tracking, admin,
                  upload + helpers (validation, rate limits, csrf)
  geo.mjs         visitor geo lookup (optional)
src/               React 19 frontend (TanStack Start)
  router.tsx      router factory (route tree from src/routes/, generated)
  client.tsx      client entry: hydration + theme init
  ssr.tsx         server entry: createStartHandler (streamed SSR)
  routes/         file-based routes: /, /s/$id, /c/$slug, /admin, /docs, /settings
  lib/            api/ (REST client modules), hooks.ts (TanStack Query layer),
                  query.ts, socket.ts (ws client), store.tsx (app context),
                  theme.ts, media.ts, voice.ts, format.ts, types.ts
  pages/          ChatPage, AdminPage, DocsPage, SettingsPage
  components/     TopBar, ChannelSidebar, MessageInput/Item, VoicePanel,
                  Onboarding, JoinInfoScreen, modals/, ui/ (Radix primitives)
scripts/           prod-server.mjs (prod SSR+proxy), flatten-client.mjs (post-build),
                  smoke.mjs (integration tests), cpanel-check.mjs, check-persist.mjs
flutter/           Flutter client (Android/Linux/Windows, same backend)`}</pre>
      </>
    ),
  },
  {
    id: "running",
    title: "Run locally",
    body: (
      <>
        <h3>1. Install</h3>
        <pre>{`npm install        # or: bun install / pnpm install`}</pre>
        <h3>2. Configure (optional)</h3>
        <p>
          Copy <code>env.example</code> → <code>.env</code> (or <code>.env.local</code>). The server loads both, with{" "}
          <code>.env.local</code> winning. With no DB configured it runs in <em>demo mode</em> (data persists to{" "}
          <code>data/db.json</code>).
        </p>
        <pre>{`# minimum useful set for local dev:
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-me
# optional: MYSQL_HOST / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE
# optional: VITE_GIPHY_API_KEY=your_giphy_key   (GIF search)`}</pre>
        <h3>3. Run</h3>
        <pre>{`npm run dev        # Start SSR on :3000, API+WS on :3001 (proxy handles /api + /ws)
npm run build      # production build (client + SSR server) into dist/
npm start          # SSR server on $PORT (default 3000), API/WS spawned on PORT+1`}</pre>
        <h3>Share the local UI (Cloudflare Tunnel)</h3>
        <pre>{`# one command: start the app and open a public HTTPS URL
bun run share    # prints https://<random>.trycloudflare.com; Ctrl+C stops both
# or run them separately
bun run dev      # terminal 1: start the app
bun run tunnel   # terminal 2: public HTTPS URL`}</pre>
        <p>
          No Cloudflare account is needed for a quick tunnel. If <code>cloudflared</code> is missing, the script downloads it
          once to <code>.bin/</code> (gitignored). The tunnel forwards the page, <code>/api</code> and <code>/ws</code>. For a
          stable hostname, set <code>CLOUDFLARE_TUNNEL_TOKEN</code> (Cloudflare Zero Trust → Networks → Tunnels).
        </p>
        <h3>4. Verify</h3>
        <pre>{`npm run smoke      # integration smoke tests (boots an isolated server on :3999)
curl http://localhost:3001/api/health   # (dev: backend lives on PORT+1)`}</pre>
        <p>
          The admin account logs in through the normal login form — admins are just users with{" "}
          <code>role="admin"</code>, so there is one login for everyone.
        </p>
      </>
    ),
  },
  {
    id: "env",
    title: "Environment variables",
    body: (
      <>
        <table>
          <thead><tr><th>Var</th><th>Purpose</th></tr></thead>
          <tbody>
            <tr><td><code>PORT</code></td><td>HTTP port in production (cPanel injects this).</td></tr>
            <tr><td><code>BACKEND_PORT</code></td><td>Force the API port (dev hosting).</td></tr>
            <tr><td><code>JWT_SECRET</code></td><td><strong>Required in production.</strong> Signs session tokens. Change it and everyone is logged out.</td></tr>
            <tr><td><code>ENCRYPTION_KEY</code></td><td>Separate key for at-rest message encryption (defaults to <code>JWT_SECRET</code>). Set a dedicated one so rotating <code>JWT_SECRET</code> never loses message history.</td></tr>
            <tr><td><code>ADMIN_USERNAME/PASSWORD</code></td><td>Bootstrap an admin user on first boot (role: admin).</td></tr>
            <tr><td><code>MYSQL_HOST/PORT/USER/PASSWORD/DATABASE</code></td><td>MySQL connection (cPanel-friendly).</td></tr>
            <tr><td><code>DATABASE_URL</code></td><td>Alternative single mysql:// URL.</td></tr>
            <tr><td><code>MYSQL_SSL=true</code></td><td>Enable TLS to the DB.</td></tr>
            <tr><td><code>UPLOAD_DIR</code></td><td>Media storage — point at your webdisk path. Defaults to ./uploads.</td></tr>
            <tr><td><code>MAX_UPLOAD_MB</code></td><td>Per-file upload cap (default 8).</td></tr>
            <tr><td><code>CORS_ORIGIN</code></td><td>Comma-separated frontend origins when frontend/backend are hosted apart.</td></tr>
            <tr><td><code>COOKIE_SECURE=false</code></td><td>Only if you run the backend over plain http cross-site.</td></tr>
            <tr><td><code>VITE_API_URL</code></td><td>Frontend: API base when hosted apart from the backend.</td></tr>
            <tr><td><code>VITE_WS_URL</code></td><td>Frontend: WebSocket URL when hosted apart.</td></tr>
            <tr><td><code>VITE_GIPHY_API_KEY</code></td><td>Frontend: enables GIF search in the composer.</td></tr>
            <tr><td><code>VITE_STUN_URL / VITE_TURN_URL…</code></td><td>Voice chat ICE servers (defaults to Google STUN).</td></tr>
            <tr><td><code>TUNNEL_PORT</code></td><td>Local port exposed by <code>bun run tunnel</code> (default <code>PORT</code> or 3000).</td></tr>
            <tr><td><code>CLOUDFLARE_TUNNEL_TOKEN</code></td><td>Run a named Cloudflare tunnel (stable hostname) instead of a quick tunnel.</td></tr>
          </tbody>
        </table>
      </>
    ),
  },
  {
    id: "auth",
    title: "Auth & security",
    body: (
      <>
        <h3>How login works</h3>
        <ul>
          <li>Passwords are hashed with <strong>bcrypt cost 12</strong>.</li>
          <li>Sessions are 30-day <strong>JWT in an httpOnly cookie</strong> (SameSite=Lax same-origin, or SameSite=None+Secure with CORS_ORIGIN).</li>
          <li>Admins are users with <code>role="admin"</code> — one login, role carried in the JWT; admin routes are gated server-side.</li>
        </ul>
        <h3>Encryption at rest</h3>
        <p>
          Message text (channel + DM) is encrypted with <strong>AES-256-GCM</strong> before it hits the database
          (<code>server/crypto.mjs</code>): the row stores ciphertext in <code>content_enc</code>, the key derives from
          <code>ENCRYPTION_KEY</code> (falling back to <code>JWT_SECRET</code>), and the API decrypts on read. Old rows
          without <code>content_enc</code> read as plaintext so existing data keeps working. Set a dedicated
          <code>ENCRYPTION_KEY</code> so rotating <code>JWT_SECRET</code> (which logs everyone out) never also locks your
          message history — a rotated encryption key makes old ciphertext undecryptable by design.
        </p>
        <h3>Badges</h3>
        <p>
          Message headers show the sender's badge: <code>OWNER</code> (server creator), <code>ADMIN</code> (role),
          <code>USER</code> (logged in), <code>ANON</code> / <code>GUEST</code> (no account). Users can override their badge
          with a custom one from <code>/settings</code> (stored per-user, max 24 chars, letters/numbers/_ - +). Badges are
          computed server-side and sent with each message (<code>attachBadges</code> in routes).
        </p>
        <h3>CSRF protection (double-submit)</h3>
        <p>
          Each session mints a CSRF token stored <em>inside</em> the JWT and mirrored in a readable cookie. State-changing
          requests must echo it in the <code>X-CSRF-Token</code> header (<code>src/lib/api/client.ts</code> does this
          automatically). A cross-site request can send cookies but can't read the token → the guard in{" "}
          <code>server/routes/helpers.mjs</code> rejects it.
        </p>
        <h3>Rate limits & cooldowns</h3>
        <ul>
          <li>Register: 10/hour · Login: 12/15min · Messages: 60/min · Uploads: 30/10min</li>
          <li>Per-server per-session send cooldown (default 5s, editable per server).</li>
        </ul>
        <h3>Other hardening</h3>
        <ul>
          <li>helmet headers, <code>x-powered-by</code> disabled, UUID/format validation on ids, ownership checks on every mutation, input length caps.</li>
        </ul>
      </>
    ),
  },
  {
    id: "media",
    title: "Storage & media",
    body: (
      <>
        <h3>Where files go</h3>
        <p>
          <code>UPLOAD_DIR</code> env wins (point it at your cPanel <strong>webdisk</strong> mount, e.g.{" "}
          <code>/home/you/webdisk/uploads</code>), otherwise <code>./uploads</code>. Files get random UUID names — the
          MIME type decides the extension (never the client filename). Serving is immutable + long-cached. Deleting a
          message deletes its stored file.
        </p>
        <h3>Compression</h3>
        <p>
          Images are re-encoded on the <strong>client</strong> (canvas → WebP, downscaled to 1600px, quality 0.8) so the
          server needs no native image libraries — a deliberate choice for zero-friction cPanel installs. See{" "}
          <code>src/lib/media.ts</code>.
        </p>
        <h3>Emoji, GIFs, voice notes</h3>
        <ul>
          <li>Emoji: emoji-picker-react in the composer popover.</li>
          <li>GIF: Giphy search — add <code>VITE_GIPHY_API_KEY</code>; selected GIFs are downloaded and uploaded like any media.</li>
          <li>Voice notes: MediaRecorder (webm/opus) → uploaded as audio attachments, played inline.</li>
        </ul>
      </>
    ),
  },
  {
    id: "voice",
    title: "Voice & video chat",
    body: (
      <>
        <p>
          Anonymous voice rooms are a <strong>WebRTC mesh</strong> signaled through the existing WebSocket: the server
          tracks who's in a channel's room (<code>voice:join/leave/presence</code>) and relays SDP/ICE offers
          (<code>voice:signal</code>) between peers — no media ever touches the server. Click the camera button in the
          room panel to share video; the mesh renegotiates the peer connections and shows video tiles to everyone.
        </p>
        <ul>
          <li>Client: <code>src/lib/voice.ts</code> (VoiceManager) + <code>src/components/VoicePanel.tsx</code>.</li>
          <li>Server: <code>server/ws.mjs</code> (voice room registry + relay).</li>
          <li>STUN defaults to Google's; for hard NATs set <code>VITE_TURN_URL</code> + credentials (e.g. free Twilio/Cloudflare TURN).</li>
          <li>Mesh is ideal for 2–6 people; for bigger rooms swap in an SFU (LiveKit/mediasoup) — the signaling protocol stays compatible.</li>
        </ul>
      </>
    ),
  },
  {
    id: "theming",
    title: "Theming",
    body: (
      <>
        <p>
          The design is <strong>flat</strong> (no gradients) and driven entirely by CSS variables on <code>&lt;html&gt;</code>{" "}
          (see <code>src/index.css</code>): each theme in <code>src/lib/theme.ts</code> sets the palette via{" "}
          <code>data-theme</code>, and fonts are Google Fonts <code>&lt;link&gt;</code>s + CSS vars.
        </p>
        <h3>Add a theme</h3>
        <pre>{`// 1. src/lib/theme.ts — register it
{ id: "candy", name: "Candy", dark: true, blurb: "…", swatch: ["#1a0f14", "#2a1620", "#f472b6"] }
// 2. src/index.css — define the palette
[data-theme="candy"] {
  --s-bg: 26 15 20; --s-surface: 42 22 32; --s-border: 60 32 46;
  --s-text: 250 240 246; --s-muted: 200 175 188; --s-faint: 140 115 128;
  --s-accent: 244 114 182; --s-accent2: 236 72 153; --s-online: 52 211 153;
  --s-warn: 251 191 36; --s-danger: 244 63 94;
}`}</pre>
        <p>
          Users pick theme + fonts in <code>/settings</code>; preferences persist in localStorage and apply before first
          paint (<code>initTheme()</code> in <code>src/client.tsx</code>).
        </p>
      </>
    ),
  },
  {
    id: "deploy",
    title: "Hosting",
    body: (
      <>
        <p>
          The app is <strong>SSR-first</strong> — the built <code>dist/</code> is not a static site, so it needs a Node
          runtime host. The repo README has the full walkthrough; the short version:
        </p>
        <ul>
          <li><strong>Docker:</strong> <code>docker compose up -d --build</code> (MySQL + app, named volumes).</li>
          <li><strong>cPanel:</strong> Node.js app (Passenger) — app root <code>~/repositories/sypher</code>, startup file <code>scripts/prod-server.mjs</code>, Node 20.19+. It serves SSR HTML + assets and spawns the Express API on <code>PORT+1</code>. Set <code>PORT</code>, <code>JWT_SECRET</code>, <code>MYSQL_*</code>, <code>ADMIN_USERNAME/PASSWORD</code>, <code>UPLOAD_DIR</code>; for webdisk storage point <code>UPLOAD_DIR</code> at the mounted path and run <code>node scripts/cpanel-check.mjs</code> for a diagnosis.</li>
          <li><strong>VPS / Railway / Render:</strong> <code>bun install && bun run build && bun run start</code> with the same env vars.</li>
        </ul>
      </>
    ),
  },
  {
    id: "api",
    title: "API reference",
    body: (
      <>
        <table>
          <thead><tr><th>Method</th><th>Path</th><th>Purpose</th></tr></thead>
          <tbody>
            <tr><td>GET</td><td><code>/api/health</code></td><td>Liveness + db mode</td></tr>
            <tr><td>POST</td><td><code>/api/auth/register</code> · <code>/login</code> · <code>/logout</code></td><td>Accounts (role-gated admin)</td></tr>
            <tr><td>GET</td><td><code>/api/auth/me</code></td><td>Current user or null</td></tr>
            <tr><td>GET/POST</td><td><code>/api/servers</code></td><td>List sidebar servers / create</td></tr>
            <tr><td>GET/PATCH/DELETE</td><td><code>/api/servers/:id</code></td><td>Detail / update / delete (owner or admin)</td></tr>
            <tr><td>GET</td><td><code>/api/servers/slug/:slug</code></td><td>Resolve a custom invite link (<code>/c/:slug</code>)</td></tr>
            <tr><td>GET</td><td><code>/api/servers/public</code></td><td>Public directory</td></tr>
            <tr><td>POST</td><td><code>/api/servers/:id/join</code></td><td>Add to my synced sidebar</td></tr>
            <tr><td>GET/POST</td><td><code>/api/dm/conversations</code></td><td>List DM threads / start one with <code>{"{userId}"}</code></td></tr>
            <tr><td>GET/POST</td><td><code>/api/dm/conversations/:id/messages</code></td><td>DM history (encrypted at rest) / send (broadcasts <code>dm:new</code>)</td></tr>
            <tr><td>GET</td><td><code>/api/users/by-username/:username</code></td><td>Resolve a handle to start a DM</td></tr>
            <tr><td>PATCH</td><td><code>/api/me/badge</code></td><td>Set your custom chat badge (≤24 chars)</td></tr>
            <tr><td>GET/POST</td><td><code>/api/channels/:id/messages</code></td><td>List (paginated) / send (cooldown + limits)</td></tr>
            <tr><td>PATCH/DELETE</td><td><code>/api/messages/:id</code></td><td>Edit / delete (owner or admin; deletes files)</td></tr>
            <tr><td>POST</td><td><code>/api/upload</code></td><td>Multipart upload (file + channelId)</td></tr>
            <tr><td>GET</td><td><code>/api/uploads/:file</code></td><td>Stored media (immutable cache)</td></tr>
            <tr><td>GET</td><td><code>/api/admin/*</code></td><td>Stats / servers / channels / logs (admin role)</td></tr>
            <tr><td>GET</td><td><code>/api/tracking</code></td><td>Anonymous visit recording</td></tr>
          </tbody>
        </table>
        <p>
          WebSocket <code>/ws</code>: <code>join</code>, <code>name</code>, <code>typing</code>, <code>ping</code>,{" "}
          <code>voice:join</code>, <code>voice:leave</code>, <code>voice:signal</code>; events:{" "}
          <code>message:new/update/delete</code>, <code>presence</code>, <code>typing</code>,{" "}
          <code>servers:changed</code>, <code>voice:presence/members/peer-joined/peer-left/signal</code>.
        </p>
      </>
    ),
  },
  {
    id: "flutter",
    title: "Flutter apps",
    body: (
      <>
        <p>
          The <code>flutter/</code> folder is a Material 3 client for the same backend — targets Android, Linux and
          Windows. It talks REST to <code>/api</code> and joins <code>/ws</code> for realtime — no Sypher-specific server
          code is needed. All tasks are Makefile targets from the repo root:
        </p>
        <pre>{`make flutter-get              # fetch deps
make flutter-run              # desktop app (Linux) -> localhost:3001
make flutter-test             # unit/widget tests (offline-safe)
make test-env                 # backend + flutter tests in one go
make flutter-build-android    # APK (needs the Android SDK)
make flutter-build-linux      # Linux release bundle
make flutter-build-windows    # Windows release bundle (build on Windows)
# API_BASE is a compile-time define, default http://localhost:3001:
make flutter-build-android API_BASE=https://api.yourdomain.com`}</pre>
        <ul>
          <li><code>lib/api/</code> — REST client (auth, servers, messages, uploads) + tiny cookie jar.</li>
          <li><code>lib/services/</code> — WebSocket channel + event streams (same <code>/ws</code> protocol).</li>
          <li><code>lib/pages/</code> — login, server list, chat.</li>
          <li>Anonymous by default, same account system, same upload endpoints.</li>
        </ul>
      </>
    ),
  },
  {
    id: "extending",
    title: "Extending Sypher",
    body: (
      <>
        <h3>Add an API endpoint</h3>
        <pre>{`// 1. server/routes/yourfeature.mjs — a Router with your handlers
export function yourRoutes(hub) { const r = express.Router(); r.get("/x", …); return r; }
// 2. server/routes/index.mjs — mount it (csrf + auth middleware already applied)
router.use(yourRoutes(hub));`}</pre>
        <h3>Add a frontend feature</h3>
        <pre>{`// 1. src/lib/api/yourfeature.ts — REST calls via request()
// 2. src/lib/hooks.ts — a useQuery/useMutation for it (TanStack handles caching)
// 3. add a file in src/routes/ for the page, or wire it into ChatPage`}</pre>
        <h3>Add a database column</h3>
        <p>
          Add the <code>ALTER TABLE</code> to <code>migrateExistingDb()</code> in <code>server/db/index.mjs</code>{" "}
          <em>and</em> the column to <code>server/schema.sql</code> (fresh installs). Boot once against MySQL to verify.
        </p>
        <h3>Conventions</h3>
        <ul>
          <li>Flat design: colors come from the CSS vars, never hardcoded hex.</li>
          <li>Server code is plain ESM .mjs — run <code>node --check</code> after edits.</li>
          <li><code>noUnusedLocals/Parameters</code> are on — keep imports clean.</li>
          <li>After backend changes, run <code>npm run smoke</code>; after frontend, <code>npm run typecheck</code> + <code>npm run build</code>.</li>
        </ul>
      </>
    ),
  },
];

export default function DocsPage() {
  const [active, setActive] = useState(SECTIONS[0].id);
  const current = SECTIONS.find((s) => s.id === active) ?? SECTIONS[0];

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <header className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent">Developer documentation</p>
        <h1 className="font-display mt-1 text-2xl font-bold text-ink">Sypher developer guide</h1>
        <p className="mt-1 max-w-2xl text-sm text-dim">
          Where everything lives, how to run and host it, and how to change it. This page ships with the app — the repo
          README mirrors it.
        </p>
      </header>

      <div className="lg:grid lg:grid-cols-[220px_1fr] lg:gap-8">
        {/* mobile nav */}
        <select
          value={active}
          onChange={(e) => setActive(e.target.value)}
          className="input mb-4 lg:hidden"
          aria-label="Docs section"
        >
          {SECTIONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>

        {/* desktop nav */}
        <nav className="sticky top-4 hidden max-h-[calc(100vh-2rem)] self-start overflow-y-auto lg:block">
          <ul className="space-y-0.5 border-l border-edge/60">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => setActive(s.id)}
                  className={`-ml-px block w-full border-l-2 py-1.5 pl-3 text-left text-[13px] transition ${
                    active === s.id
                      ? "border-accent font-semibold text-accent"
                      : "border-transparent text-dim hover:text-ink"
                  }`}
                >
                  {s.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <article className="prose-docs min-w-0">
          <h2 className="font-display text-lg font-bold text-ink">{current.title}</h2>
          <div className="mt-3">{current.body}</div>
        </article>
      </div>
    </div>
  );
}
