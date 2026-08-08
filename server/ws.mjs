// Nefonym WebSocket hub.
// - Guests subscribe to one channel at a time and get realtime message events.
// - Admin sockets (identified by the admin cookie) receive every channel.
// - Typing indicators are tracked per channel with a short TTL and broadcast
//   as "{count} people typing" along with the display names.
// - Online presence is tracked per channel (join / leave / ping heartbeat).

import { WebSocketServer } from "ws";
import { readAdminToken, readUserToken, verifyToken } from "./auth.mjs";

const TYPING_TTL = 3500; // ms a typing flag stays valid
const FLUSH_INTERVAL = 700; // ms between typing broadcasts

export function createHub(server) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16 * 1024 });
  const clients = new Map(); // ws -> state
  const typing = new Map(); // channelId -> Map(sessionId -> {name, ts})
  const presence = new Map(); // channelId -> Map(sessionId -> name)
  const pendingTyping = new Set(); // channelIds dirty for the next flush

  const GUEST_RE = /^[a-zA-Z0-9_-]{8,64}$/;

  function guestIdFrom(req) {
    // 1) Same-origin (or SameSite=None cookie): read the guest cookie.
    const cookies = req.headers.cookie || "";
    const match = cookies.match(new RegExp(`(?:^|;\\s*)nefonym_guest=([^;]+)`));
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (GUEST_RE.test(id)) return id;
    }
    // 2) Cross-origin fallback: browsers can't set headers on a WebSocket, so
    // the client passes its guest id as ?gid= on the socket URL. Same value the
    // API receives via X-Guest-Id, so presence/ownership stay consistent.
    try {
      const u = new URL(req.url, "http://localhost");
      const gid = u.searchParams.get("gid") || "";
      return GUEST_RE.test(gid) ? gid : null;
    } catch {
      return null;
    }
  }

  function adminFrom(req) {
    const token = readAdminToken({ cookies: parseCookies(req.headers.cookie) });
    return verifyToken(token);
  }

  function userFrom(req) {
    const token = readUserToken({ cookies: parseCookies(req.headers.cookie) });
    const u = verifyToken(token);
    return u && u.role === "user" ? u : null;
  }

  function parseCookies(cookieHeader = "") {
    const out = {};
    for (const part of cookieHeader.split(";")) {
      const [k, ...v] = part.trim().split("=");
      if (k) out[k] = decodeURIComponent(v.join("="));
    }
    return out;
  }

  function send(ws, payload) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
  }

  function channelSockets(channelId) {
    const out = [];
    const target = String(channelId);
    for (const [ws, st] of clients) {
      if (st.channel === "*" || st.channel === target) out.push(ws);
    }
    return out;
  }

  function broadcastToChannel(channelId, payload) {
    for (const ws of channelSockets(channelId)) send(ws, payload);
  }

  function broadcastAll(payload) {
    for (const ws of clients.keys()) send(ws, payload);
  }

  function broadcastPresence(channelId) {
    const m = presence.get(channelId);
    const names = m ? [...m.values()] : [];
    broadcastToChannel(channelId, { type: "presence", channelId, count: names.length, names });
  }

  function broadcastTyping(channelId) {
    const m = typing.get(channelId);
    const names = [];
    if (m) {
      const now = Date.now();
      for (const [sid, t] of m) {
        if (now - t.ts > TYPING_TTL) m.delete(sid);
        else names.push(t.name);
      }
      if (m.size === 0) typing.delete(channelId);
    }
    broadcastToChannel(channelId, { type: "typing", channelId, names, count: names.length });
  }

  const flushTimer = setInterval(() => {
    if (!pendingTyping.size) return;
    for (const ch of pendingTyping) broadcastTyping(ch);
    pendingTyping.clear();
  }, FLUSH_INTERVAL);

  const heartbeat = setInterval(() => {
    for (const [ws, st] of clients) {
      if (!st.alive) {
        ws.terminate();
        clients.delete(ws);
        continue;
      }
      st.alive = false;
      ws.ping();
    }
  }, 25000);

  wss.on("connection", (ws, req) => {
    // Logged-in users share one presence identity ("u:<id>") across devices;
    // guests keep their per-browser guest id.
    const user = userFrom(req);
    const sessionId = user ? `u:${user.sub}` : guestIdFrom(req);
    const admin = adminFrom(req);
    const state = {
      sessionId,
      isAdmin: Boolean(admin),
      channel: admin ? "*" : null,
      name: "Anon",
      alive: true,
    };
    clients.set(ws, state);

    ws.on("pong", () => (state.alive = true));

    ws.on("message", (raw) => {
      let data;
      try {
        data = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!data || typeof data.type !== "string") return;

      if (data.type === "join" && data.channelId && !state.isAdmin) {
        const ch = String(data.channelId);
        // Switching channels? Drop us from the previous channel's presence so
        // counts stay accurate (this used to leave stale ghosts behind).
        if (state.channel && state.channel !== "*" && state.channel !== ch && presence.has(state.channel)) {
          presence.get(state.channel).delete(state.sessionId);
          broadcastPresence(state.channel);
        }
        if (typeof data.name === "string" && data.name) state.name = data.name.slice(0, 32);
        state.channel = ch;
        if (!presence.has(ch)) presence.set(ch, new Map());
        presence.get(ch).set(sessionId, state.name);
        broadcastPresence(ch);
        // show fresh typing state to the joiner
        send(ws, { type: "typing", channelId: ch, names: [], count: 0 });
      }

      // lightweight display-name update (presence rename without a rejoin)
      if (data.type === "name" && state.channel && state.channel !== "*") {
        if (typeof data.name === "string" && data.name) state.name = data.name.slice(0, 32);
        const ch = state.channel;
        if (!presence.has(ch)) presence.set(ch, new Map());
        presence.get(ch).set(state.sessionId, state.name);
        broadcastPresence(ch);
      }

      if (data.type === "typing" && state.channel) {
        if (typeof data.name === "string" && data.name) state.name = data.name.slice(0, 32);
        const ch = state.channel;
        if (!typing.has(ch)) typing.set(ch, new Map());
        typing.get(ch).set(sessionId, { name: state.name, ts: Date.now() });
        pendingTyping.add(ch);
      }

      if (data.type === "ping") state.alive = true;
    });

    ws.on("close", () => {
      const ch = state.channel;
      clients.delete(ws);
      if (ch && ch !== "*" && presence.has(ch)) {
        presence.get(ch).delete(state.sessionId);
        broadcastPresence(ch);
      }
    });

    ws.on("error", () => {
      ws.terminate();
    });
  });

  wss.on("error", (err) => {
    console.error("[ws] server error:", err.message);
  });

  return {
    wss,
    broadcastToChannel,
    broadcastAll,
    close: () => {
      clearInterval(flushTimer);
      clearInterval(heartbeat);
    },
  };
}
