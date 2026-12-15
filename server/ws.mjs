// Sypher WebSocket hub.
// - Guests subscribe to one channel at a time and get realtime message events.
// - Admin sockets (identified by the admin cookie) receive every channel.
// - Typing indicators are tracked per channel with a short TTL and broadcast
//   as "{count} people typing" along with the display names.
// - Online presence is tracked per channel (join / leave / ping heartbeat).
// - Anonymous voice rooms: members register via voice:join, peer signals
//   (WebRTC offers/answers/ICE) are relayed by session id, and presence is
//   broadcast so clients can tear down connections when someone leaves.

import { WebSocketServer } from "ws";
import { readUserToken, verifyToken } from "./auth.mjs";

const TYPING_TTL = 3500; // ms a typing flag stays valid
const FLUSH_INTERVAL = 700; // ms between typing broadcasts

export function createHub(server) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16 * 1024 });
  const clients = new Map(); // ws -> state
  const typing = new Map(); // channelId -> Map(sessionId -> {name, ts})
  const presence = new Map(); // channelId -> Map(sessionId -> name)
  const pendingTyping = new Set(); // channelIds dirty for the next flush
  const voice = new Map(); // channelId -> Map(sessionId -> name)
  const sessionSockets = new Map(); // sessionId -> Set(ws) for peer signaling

  const GUEST_RE = /^[a-zA-Z0-9_-]{8,64}$/;

  function guestIdFrom(req) {
    // 1) Same-origin (or SameSite=None cookie): read the guest cookie.
    const cookies = req.headers.cookie || "";
    const match = cookies.match(new RegExp(`(?:^|;\\s*)sypher_guest=([^;]+)`));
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

  // Any logged-in account (admins are users with role="admin"): admins receive
  // every channel, so they get realtime moderation view of the whole site.
  function userFrom(req) {
    const token = readUserToken({ cookies: parseCookies(req.headers.cookie) });
    return verifyToken(token);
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

  function voiceMembers(channelId) {
    const m = voice.get(channelId);
    return m ? [...m.entries()].map(([id, name]) => ({ id, name })) : [];
  }

  function broadcastVoicePresence(channelId) {
    broadcastToChannel(channelId, { type: "voice:presence", channelId, members: voiceMembers(channelId) });
  }

  function removeFromVoice(channelId, sessionId) {
    if (!channelId || !voice.has(channelId)) return;
    const room = voice.get(channelId);
    if (room.has(sessionId)) {
      room.delete(sessionId);
      if (room.size === 0) voice.delete(channelId);
      broadcastVoicePresence(channelId);
      broadcastToChannel(channelId, { type: "voice:peer-left", channelId, id: sessionId });
    }
  }

  function relaySignal(targetId, payload) {
    const sockets = sessionSockets.get(targetId);
    if (!sockets) return;
    for (const ws of sockets) send(ws, payload);
  }

  // Direct-message delivery: push an event to every socket of a logged-in user
  // (session ids are "u:<userId>" — see the connection handler below).
  function broadcastToUser(userId, payload) {
    const sockets = sessionSockets.get(`u:${userId}`);
    if (!sockets) return;
    for (const ws of sockets) send(ws, payload);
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
    const isAdmin = Boolean(user && user.role === "admin");
    const state = {
      sessionId,
      isAdmin,
      channel: isAdmin ? "*" : null,
      voiceChannel: null, // channel id of the voice room we joined (null = not in voice)
      name: "Anon",
      alive: true,
    };
    clients.set(ws, state);
    if (sessionId) {
      if (!sessionSockets.has(sessionId)) sessionSockets.set(sessionId, new Set());
      sessionSockets.get(sessionId).add(ws);
    }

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

      // ── anonymous voice rooms ──
      if (data.type === "voice:join" && sessionId) {
        const ch = String(data.channelId || "");
        if (!ch) return;
        // You must be subscribed to that channel (or be an admin) to talk in it.
        if (!state.isAdmin && state.channel !== ch) return;
        if (typeof data.name === "string" && data.name) state.name = data.name.slice(0, 32);
        if (state.voiceChannel && state.voiceChannel !== ch) removeFromVoice(state.voiceChannel, sessionId);
        if (!voice.has(ch)) voice.set(ch, new Map());
        voice.get(ch).set(sessionId, state.name);
        state.voiceChannel = ch;
        send(ws, { type: "voice:members", channelId: ch, members: voiceMembers(ch) });
        broadcastVoicePresence(ch);
        broadcastToChannel(ch, { type: "voice:peer-joined", channelId: ch, id: sessionId, name: state.name });
      }

      if (data.type === "voice:leave" && sessionId) {
        const ch = String(data.channelId || "");
        if (ch) {
          removeFromVoice(ch, sessionId);
          if (state.voiceChannel === ch) state.voiceChannel = null;
        }
      }

      // WebRTC signaling relay: {to: sessionId, data: {type, sdp|candidate}}
      // Relay with the room id (state.channel is "*" for admins, which clients
      // would drop) and only between two members of the same voice room.
      if (data.type === "voice:signal" && sessionId) {
        const target = String(data.to || "");
        if (!target || target === sessionId) return;
        const ch = state.voiceChannel;
        if (!ch) return;
        const room = voice.get(ch);
        if (!room || !room.has(sessionId) || !room.has(target)) return;
        relaySignal(target, { type: "voice:signal", channelId: ch, from: sessionId, data: data.data });
      }

      if (data.type === "ping") state.alive = true;
    });

    ws.on("close", () => {
      const ch = state.channel;
      clients.delete(ws);
      if (sessionId && sessionSockets.has(sessionId)) {
        const set = sessionSockets.get(sessionId);
        set.delete(ws);
        if (set.size === 0) sessionSockets.delete(sessionId);
      }
      if (ch && ch !== "*" && presence.has(ch)) {
        presence.get(ch).delete(state.sessionId);
        broadcastPresence(ch);
      }
      if (sessionId) {
        for (const roomChannel of [...voice.keys()]) removeFromVoice(roomChannel, sessionId);
        state.voiceChannel = null;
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
    broadcastToUser,
    close: () => {
      clearInterval(flushTimer);
      clearInterval(heartbeat);
    },
  };
}
