// Sypher integration smoke test (`npm run smoke`): boots the server on port
// 3999 with an in-memory store and exercises auth (one account system with
// roles), CRUD, cooldowns, permissions, payments, tracking and realtime
// WebSocket delivery. Exits non-zero on failure.
import { spawn } from "node:child_process";
import { WebSocket } from "ws";

const ROOT = process.cwd();
const PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}`;
const WS = `ws://127.0.0.1:${PORT}/ws`;

let failures = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  if (!cond) failures++;
};

const child = spawn("node", ["server/index.mjs"], {
  cwd: ROOT,
  env: {
    ...process.env,
    BACKEND_PORT: String(PORT),
    NODE_ENV: "test",
    DB_MODE: "memory", // always test against the clean in-memory store
    ADMIN_USERNAME: "admin",
    ADMIN_PASSWORD: "secret123",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));

const waitFor = (needle, ms = 10000) =>
  new Promise((res, rej) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (out.includes(needle)) {
        clearInterval(iv);
        res();
      } else if (Date.now() - t0 > ms) {
        clearInterval(iv);
        rej(new Error(`timeout waiting for "${needle}". Logs:\n${out}`));
      }
    }, 100);
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One cookie: sypher_user (session) + sypher_csrf (double-submit CSRF token).
// Admins are users with role="admin", so the same cookie is used for admin and
// user endpoints. Pass auth:false to act as an anonymous guest (the server
// assigns a fresh guest id via X-Guest-Id). Authed state-changing requests echo
// the CSRF token in the X-CSRF-Token header, exactly like the web client.
let cookie = "";
let csrf = "";
const api = async (path, { method = "GET", body, guest, auth = true, skipCsrf = false } = {}) => {
  const res = await fetch(BASE + "/api" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(guest ? { "X-Guest-Id": guest } : {}),
      ...(auth && cookie ? { Cookie: cookie } : {}),
      ...(auth && !skipCsrf && csrf && method !== "GET" ? { "X-CSRF-Token": csrf } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  // Match each cookie by NAME — the joined Set-Cookie header can contain
  // several cookies in any order (session, csrf, guest…).
  const setCookie = res.headers.get("set-cookie") || "";
  const sessionMatch = setCookie.match(/(?:^|,\s*)sypher_user=([^;,]+)/);
  if (sessionMatch) cookie = `sypher_user=${sessionMatch[1]}`;
  const csrfMatch = setCookie.match(/(?:^|,\s*)sypher_csrf=([^;,]+)/);
  if (csrfMatch) csrf = decodeURIComponent(csrfMatch[1]);
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
};

const registerUser = async (username, password) => {
  cookie = "";
  csrf = "";
  const r = await api("/auth/register", { method: "POST", body: { username, password } });
  return r;
};

try {
  await waitFor("listening");
  console.log("── server booted ──");

  let r = await api("/health");
  ok("health ok", r.status === 200 && r.json.ok === true, r.json.db);

  const guest = "test-guest-0001";
  r = await api("/servers", { guest, auth: false });
  ok("servers empty for guest", r.status === 200 && r.json.length === 0);

  // ── Admin is a user: same login, role-gated routes ──
  r = await api("/auth/login", { method: "POST", body: { username: "admin", password: "secret123" } });
  ok("admin logs in as a user", r.status === 200 && r.json.username === "admin" && r.json.role === "admin");
  // CSRF guard: authed state-changing request without the token is rejected.
  r = await api("/admin/servers", { method: "POST", body: { name: "No CSRF" }, skipCsrf: true });
  ok("authed POST without CSRF token rejected", r.status === 403);
  r = await api("/auth/login", { method: "POST", body: { username: "admin", password: "wrong" } });
  ok("admin login rejected", r.status === 401);
  r = await api("/auth/me");
  ok("me reports admin role", r.status === 200 && r.json.role === "admin");

  r = await api("/admin/servers", { method: "POST", body: { name: "Lounge", description: "cool", cooldown_seconds: 1 } });
  ok("admin creates server (public default)", r.status === 201 && r.json.cooldown_seconds === 1 && r.json.visibility === "public", r.json.name);
  const serverId = r.json.id;
  ok("server id is a uuid", typeof serverId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(serverId), serverId);

  r = await api(`/admin/servers/${serverId}/channels`, { method: "POST", body: { name: "general", topic: "hello" } });
  ok("create channel", r.status === 201, r.json.name);
  const channelId = r.json.id;

  // Admin can broadcast a server to EVERY visitor's sidebar (visibility 'all').
  r = await api("/admin/servers", {
    method: "POST",
    body: { name: "Town Square", description: "for everyone", visibility: "all", welcome_text: "Welcome home." },
  });
  ok("admin creates 'all' server", r.status === 201 && r.json.visibility === "all");
  const allServerId = r.json.id;
  r = await api(`/servers/${allServerId}`, { auth: false });
  ok("server detail has welcome + member count", r.status === 200 && r.json.welcome_text === "Welcome home." && typeof r.json.member_count === "number");
  r = await api("/servers", { guest, auth: false });
  ok("guest sidebar includes broadcast server", r.status === 200 && r.json.some((s) => s.id === allServerId));
  r = await api("/servers/public", { auth: false });
  ok("broadcast server also in directory", r.status === 200 && r.json.some((s) => s.id === allServerId));

  r = await api(`/channels/${channelId}/messages`, {
    method: "POST",
    guest,
    auth: false,
    body: { content: "Hello world from anon", display_name: "" },
  });
  ok("send anon message", r.status === 201 && r.json.display_name === "Anon" && r.json.mine === true, r.json.display_name);
  ok("anon badge is ANON", r.json.badge === "ANON", r.json.badge);
  ok("message body round-trips (encryption)", r.json.content === "Hello world from anon");
  const msgId = r.json.id;

  r = await api(`/channels/${channelId}/messages`, { method: "POST", guest, auth: false, body: { content: "too fast" } });
  ok("cooldown enforced", r.status === 429, `retryAfter=${r.json.retryAfter}`);
  await sleep(1100);

  r = await api(`/channels/${channelId}/messages`, { method: "POST", guest, auth: false, body: { content: "I am Bob", display_name: "Bob" } });
  ok("send named message", r.status === 201 && r.json.display_name === "Bob" && r.json.is_anon === false);
  ok("named guest badge is GUEST", r.json.badge === "GUEST", r.json.badge);

  r = await api(`/channels/${channelId}/messages`, { method: "POST", guest, auth: false, body: { content: "x".repeat(4001), display_name: "" } });
  ok("4000 char limit", r.status === 400);
  await sleep(1100);

  // Cooldown 0 must mean "no cooldown" (a falsy-0 regression guard).
  r = await api(`/admin/servers/${serverId}`, { method: "PATCH", body: { cooldown_seconds: 0 } });
  ok("set cooldown 0", r.status === 200 && r.json.cooldown_seconds === 0);
  r = await api(`/channels/${channelId}/messages`, { method: "POST", guest, auth: false, body: { content: "rapid 1", display_name: "" } });
  const rFast = await api(`/channels/${channelId}/messages`, { method: "POST", guest, auth: false, body: { content: "rapid 2", display_name: "" } });
  ok("cooldown 0 allows rapid sends", r.status === 201 && rFast.status === 201, `1=${r.status} 2=${rFast.status}`);

  r = await api(`/channels/${channelId}/messages`, { method: "POST", guest, auth: false, body: { content: "replying", display_name: "Bob", reply_to: msgId } });
  ok("reply created", r.status === 201 && r.json.reply_to === msgId);

  r = await api(`/messages/${msgId}`, { method: "PATCH", guest, auth: false, body: { content: "edited!" } });
  ok("edit own message", r.status === 200 && r.json.content === "edited!" && r.json.edited_at);

  await sleep(1100);
  r = await api(`/channels/${channelId}/messages`, { method: "POST", guest, auth: false, body: { content: "other guy", display_name: "Carol" } });
  const otherId = r.json.id;
  r = await api(`/messages/${otherId}`, { method: "DELETE", guest: "test-guest-0002", auth: false });
  ok("cannot delete others", r.status === 403);

  r = await api(`/messages/${otherId}`, { method: "DELETE" });
  ok("admin deletes any message", r.status === 200);

  r = await api(`/channels/${channelId}/messages`, { guest, auth: false });
  ok("messages listed", r.status === 200 && r.json.messages.length >= 2, `count=${r.json.messages.length}`);
  const msgIds = r.json.messages.map((m) => m.id);
  ok(
    "messages oldest-first",
    msgIds.every((id, i) => i === 0 || id > msgIds[i - 1]),
    msgIds.join(",")
  );

  // ── Uploads: store a file, attach it to a message, delete both ──
  {
    const fd = new FormData();
    fd.append("file", new Blob(["sypher smoke upload"], { type: "text/plain" }), "smoke.txt");
    fd.append("channelId", String(channelId));
    const up = await fetch(`${BASE}/api/upload`, {
      method: "POST",
      headers: { "X-Guest-Id": guest },
      body: fd,
    });
    const att = await up.json();
    ok("upload stores a file", up.status === 201 && Boolean(att?.url) && att.kind === "file", att?.url || up.status);
    const served = await fetch(`${BASE}${att.url}`);
    ok("stored file is served back", served.status === 200 && (await served.text()) === "sypher smoke upload");
    r = await api(`/channels/${channelId}/messages`, {
      method: "POST",
      guest,
      auth: false,
      body: { content: "with a file", display_name: "", attachment: att },
    });
    ok("message carries the attachment", r.status === 201 && r.json.attachment?.url === att.url);
    r = await api(`/messages/${r.json.id}`, { method: "DELETE", guest, auth: false });
    ok("delete attached message", r.status === 200);
    const gone = await fetch(`${BASE}${att.url}`);
    ok("stored file deleted with the message", gone.status === 404);
  }

  r = await api("/payments", {
    method: "POST",
    auth: false,
    body: { name: "Tony Stark", email: "t@stark.com", cardNumber: "4242424242424242", expiry: "12/29", cvv: "123", plan: "premium" },
  });
  ok("payment succeeds (no joke copy)", r.status === 201 && r.json.status === "success" && !r.json.joke && r.json.plan === "Premium");
  ok("amount from server whitelist", r.json.amount === 999, String(r.json.amount));
  r = await api("/admin/payments");
  ok(
    "admin sees payments",
    r.status === 200 && r.json.length === 1 && r.json[0].card_last4 === "4242" && r.json[0].plan === "Premium"
  );
  ok("card stored hashed", !r.json[0].card_hash.includes("4242424242424242"));

  r = await api("/me/visit", { method: "POST", guest, auth: false, body: { path: "/" } });
  ok("visit logged", r.status === 200);
  r = await api("/me/tracking", { guest, auth: false });
  ok("tracking hidden from guests", r.status === 401);
  r = await api("/me/tracking", { guest });
  ok("admin can view tracking", r.status === 200 && r.json.session_id === guest && r.json.visits.length >= 1);
  r = await api("/admin/visits");
  ok("admin sees visits", r.status === 200 && r.json.length >= 1);

  // ── User accounts: register / login / create server / join / public dir ──
  r = await registerUser("alice", "password123");
  ok("user register", r.status === 201 && r.json.username === "alice" && r.json.role === "user");
  r = await registerUser("alice", "password123");
  ok("duplicate register rejected", r.status === 409);
  r = await api("/auth/login", { method: "POST", body: { username: "alice", password: "wrong" } });
  ok("user login rejected", r.status === 401);
  r = await api("/auth/login", { method: "POST", body: { username: "alice", password: "password123" } });
  ok("user login", r.status === 200 && r.json.username === "alice" && r.json.role === "user");
  r = await api("/auth/me");
  ok("user me", r.status === 200 && r.json.username === "alice");

  r = await api("/servers", { guest, auth: false });
  ok("guest sees only broadcast servers", r.status === 200 && !r.json.some((s) => s.id === serverId));
  r = await api("/servers", { method: "POST", guest, auth: false, body: { name: "no" } });
  ok("guest cannot create server", r.status === 401);

  r = await api("/servers", {
    method: "POST",
    body: { name: "Alice Hideout", description: "my place", cooldown_seconds: 2, welcome_text: "Secret base." },
  });
  ok("user creates server (link-only)", r.status === 201 && r.json.visibility === "link" && r.json.owner_id !== null, r.json.name);
  const userServerId = r.json.id;
  const detail = await api(`/servers/${userServerId}`);
  ok("auto 'general' channel created", detail.status === 200 && detail.json.channels.some((c) => c.name === "general"));
  ok("welcome text persisted", detail.status === 200 && detail.json.welcome_text === "Secret base.");
  const userChannelId = detail.json.channels[0].id;

  r = await api("/servers");
  ok("my servers includes owned", r.status === 200 && r.json.some((s) => s.id === userServerId));

  r = await registerUser("bob", "password456");
  ok("bob registers", r.status === 201);
  const bobId = r.json.id;
  r = await api(`/servers/${userServerId}`, {
    method: "PATCH",
    body: { visibility: "public" },
  });
  ok("non-owner cannot modify server", r.status === 403);
  r = await api(`/servers/${userServerId}`, { method: "PATCH", body: { visibility: "all" } });
  ok("non-admin cannot broadcast a server", r.status === 403);

  r = await api("/auth/login", { method: "POST", body: { username: "alice", password: "password123" } });
  ok("alice re-login", r.status === 200);
  r = await api(`/servers/${userServerId}`, {
    method: "PATCH",
    body: { visibility: "public" },
  });
  ok("owner sets server public", r.status === 200 && r.json.visibility === "public");
  r = await api("/servers/public", { auth: false });
  ok("public directory lists it", r.status === 200 && r.json.some((s) => s.id === userServerId));

  // ── Custom invite links (slug) + owner badge + custom badge ──
  r = await api(`/servers/${userServerId}`, { method: "PATCH", body: { slug: "Alice-Hideout" } });
  ok("owner sets custom slug (lowercased)", r.status === 200 && r.json.slug === "alice-hideout", r.json.slug);
  r = await api("/servers/slug/alice-hideout", { auth: false });
  ok("custom link resolves", r.status === 200 && r.json.id === userServerId && r.json.channels.length >= 1);
  // Duplicate slug must be rejected on a DIFFERENT server (same-server PATCHes
  // are allowed — that's how you keep an unchanged slug).
  r = await api("/auth/register", { method: "POST", body: { username: "carol", password: "password789" } });
  ok("carol registers", r.status === 201);
  r = await api("/servers", { method: "POST", body: { name: "Carol's Club", slug: "alice-hideout" } });
  ok("duplicate slug rejected", r.status === 409);
  // alice logs back in (carol's registration swapped the cookie)
  r = await api("/auth/login", { method: "POST", body: { username: "alice", password: "password123" } });
  ok("alice returns for badge tests", r.status === 200);
  r = await api(`/servers/${userServerId}`, { method: "PATCH", body: { slug: "bad slug!" } });
  ok("invalid slug rejected", r.status === 400);
  r = await api(`/channels/${userChannelId}/messages`, {
    method: "POST",
    body: { content: "from the owner", display_name: "alice" },
  });
  ok("owner badge is OWNER", r.status === 201 && r.json.badge === "OWNER", r.json.badge);
  r = await api("/me/badge", { method: "PATCH", body: { badge: "BOSS" } });
  ok("set custom badge", r.status === 200 && r.json.badge === "BOSS");
  await sleep(2100); // wait out alice's 2s server cooldown before the next send
  r = await api(`/channels/${userChannelId}/messages`, {
    method: "POST",
    body: { content: "badge override", display_name: "alice" },
  });
  ok("custom badge replaces OWNER", r.status === 201 && r.json.badge === "BOSS", r.json.badge);
  r = await api("/auth/me");
  ok("me reports custom badge", r.status === 200 && r.json.custom_badge === "BOSS");

  // Admins are users too — they must be able to DM and set badges (a
  // regression guard: requireUser used to reject role="admin" accounts).
  r = await api("/auth/login", { method: "POST", body: { username: "admin", password: "secret123" } });
  ok("admin logs in (for DM test)", r.status === 200);
  r = await api("/dm/conversations", { method: "POST", body: { userId: bobId } });
  ok("admin can start a DM", r.status === 201, JSON.stringify(r.json).slice(0, 80));
  const adminConvId = r.json.id;
  r = await api(`/dm/conversations/${adminConvId}/messages`, { method: "POST", body: { content: "mod note" } });
  ok("admin can send a DM", r.status === 201 && r.json.content === "mod note");
  r = await api("/me/badge", { method: "PATCH", body: { badge: "SHERIFF" } });
  ok("admin can set a custom badge", r.status === 200 && r.json.badge === "SHERIFF");

  // ── Direct messages between logged-in users ──
  r = await api("/auth/login", { method: "POST", body: { username: "alice", password: "password123" } });
  ok("alice re-login for DM", r.status === 200);
  r = await api("/dm/conversations", { method: "POST", body: { userId: bobId } });
  ok("start DM with bob", r.status === 201 && r.json.other.username === "bob", r.json.other?.username);
  const convId = r.json.id;
  r = await api(`/dm/conversations/${convId}/messages`, { method: "POST", body: { content: "psst, secret plans" } });
  ok("send DM", r.status === 201 && r.json.content === "psst, secret plans" && r.json.mine === true);
  ok("DM sender badge", r.json.badge === "BOSS" || r.json.badge === "USER", r.json.badge);
  r = await api(`/dm/conversations/${convId}/messages`);
  ok("DM messages listed (decrypted round-trip)", r.status === 200 && r.json.messages.length === 1 && r.json.messages[0].content === "psst, secret plans");
  r = await api("/dm/conversations");
  ok("DM appears in my list with last message", r.status === 200 && r.json.some((c) => c.id === convId) && r.json[0].last_message?.content === "psst, secret plans");
  r = await api(`/dm/conversations/${convId}/messages`, { guest: "dm-stranger-0001", auth: false });
  ok("guests cannot read DMs", r.status === 401);
  r = await api("/dm/conversations", { method: "POST", body: { userId: 999999 } });
  ok("DM to unknown user rejected", r.status === 404);

  r = await api(`/channels/${userChannelId}/messages`, {
    method: "POST",
    guest,
    auth: false,
    body: { content: "guests can chat anywhere", display_name: "" },
  });
  ok("guest can message in any server", r.status === 201);

  r = await api("/auth/login", { method: "POST", body: { username: "bob", password: "password456" } });
  ok("bob re-login", r.status === 200);
  r = await api(`/servers/${userServerId}/join`, { method: "POST" });
  ok("user joins server", r.status === 200);
  r = await api("/servers");
  ok("joined server synced to my list", r.status === 200 && r.json.some((s) => s.id === userServerId));

  r = await api("/auth/login", { method: "POST", body: { username: "alice", password: "password123" } });
  ok("alice logs back in to delete", r.status === 200);
  r = await api(`/servers/${userServerId}`, { method: "DELETE" });
  ok("owner can delete server", r.status === 200);
  r = await api("/servers/public", { auth: false });
  ok("server gone from directory", r.status === 200 && !r.json.some((s) => s.id === userServerId));

  await new Promise((res) => {
    const ws = new WebSocket(WS);
    let gotNew = false;
    let gotTyping = false;
    const t = setTimeout(() => {
      ok("ws message:new received", gotNew);
      ok("ws typing received", gotTyping);
      ws.close();
      res();
    }, 6000);
    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "join", channelId, name: "WsGuy" }));
    });
    ws.on("message", (raw) => {
      const d = JSON.parse(raw.toString());
      if (d.type === "message:new" && d.message.channel_id === channelId) gotNew = true;
      if (d.type === "typing") gotTyping = true;
    });
    ws.on("error", () => {
      /* ignore */
    });
    setTimeout(() => {
      fetch(`${BASE}/api/channels/${channelId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Guest-Id": "test-guest-0003" },
        body: JSON.stringify({ content: "ws ping", display_name: "" }),
      }).catch(() => {});
      const ty = new WebSocket(WS);
      ty.on("open", () => {
        ty.send(JSON.stringify({ type: "join", channelId, name: "Typer" }));
        setTimeout(() => ty.send(JSON.stringify({ type: "typing", name: "Typer" })), 200);
      });
    }, 800);
  });

  // ── CORS (separate frontend/backend hosting) ──
  {
    const child2 = spawn("node", ["server/index.mjs"], {
      cwd: ROOT,
      env: {
        ...process.env,
        BACKEND_PORT: "3998",
        NODE_ENV: "test", // keep the demo store from touching data/db.json
        DB_MODE: "memory",
        CORS_ORIGIN: "https://front.example.com,https://other.example.com",
        ADMIN_USERNAME: "admin",
        ADMIN_PASSWORD: "secret123",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out2 = "";
    child2.stdout.on("data", (d) => (out2 += d));
    child2.stderr.on("data", (d) => (out2 += d));
    try {
      const B2 = "http://127.0.0.1:3998";
      const t0 = Date.now();
      while (!out2.includes("listening on 0.0.0.0:3998") && Date.now() - t0 < 10000) await sleep(100);
      const preflight = await fetch(`${B2}/api/servers`, {
        method: "OPTIONS",
        headers: {
          Origin: "https://front.example.com",
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "Content-Type, X-Guest-Id",
        },
      });
      ok("CORS preflight answered", preflight.status === 204, `status ${preflight.status}`);
      ok("CORS allows listed origin", preflight.headers.get("access-control-allow-origin") === "https://front.example.com");
      ok("CORS allows credentials", preflight.headers.get("access-control-allow-credentials") === "true");
      const got = await fetch(`${B2}/api/health`, { headers: { Origin: "https://front.example.com" } });
      ok("CORS echoes origin on GET", got.headers.get("access-control-allow-origin") === "https://front.example.com");
      const denied = await fetch(`${B2}/api/health`, { headers: { Origin: "https://evil.example.com" } });
      ok("CORS denies unlisted origin", !denied.headers.get("access-control-allow-origin"));
    } catch (err) {
      ok("CORS block", false, err.message);
    } finally {
      child2.kill("SIGTERM");
    }
  }

  console.log(`\n${failures === 0 ? "ALL TESTS PASSED" : failures + " TEST(S) FAILED"}`);
} catch (err) {
  console.log("ERROR:", err.message);
  failures++;
} finally {
  child.kill("SIGTERM");
  setTimeout(() => process.exit(failures === 0 ? 0 : 1), 500);
}
