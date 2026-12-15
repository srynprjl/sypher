// Anonymous voice & video chat — WebRTC mesh over the Sypher WebSocket.
//
// How it works:
//   1. join() requests mic access, then sends `voice:join` on the socket.
//   2. The server answers with `voice:members` and tells everyone else we
//      joined (`voice:peer-joined`). Both sides create a connection per peer.
//   3. Connections use the "perfect negotiation" pattern: any local track
//      change (join, camera on/off) triggers an offer via negotiationneeded;
//      glare is settled by a polite/impolite role based on session id.
//   4. SDP descriptions and ICE candidates are relayed with `voice:signal`.
//      Candidates that arrive before the remote description are queued.
//   5. setVideo(true/false) adds/removes the camera track on every connection.
//   6. leave() closes every connection, stops mic/camera and tells the room.
//
// Mesh = each pair has its own connection: fine for small anon rooms (2–6).
// STUN comes from VITE_STUN_URL (defaults to Google's public STUN). For rooms
// with hard NATs behind symmetric NAT you may want VITE_TURN_URL with TURN
// credentials — see docs.

import { chatSocket, type SocketStatus } from "./socket";

export interface VoiceMember {
  id: string;
  name: string;
}

export interface LocalMediaState {
  stream: MediaStream | null;
  videoOn: boolean;
  muted: boolean;
}

type Handler = (data: unknown) => void;

interface Peer {
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  stream: MediaStream | null;
}

class VoiceManager {
  private peers = new Map<string, Peer>();
  private names = new Map<string, string>(); // peerId -> display name
  private localStream: MediaStream | null = null;
  private channelId: number | null = null;
  private myId: string | null = null; // our session id (guest uuid or u:<userId>)
  private muted = false;
  private handlers = new Map<string, Set<Handler>>();
  private offs: (() => void)[] = [];
  private joinGen = 0; // bumps on leave() to cancel an in-flight join
  private watchedTracks = new WeakSet<MediaStreamTrack>();
  private watchedStreams = new WeakSet<MediaStream>();

  private stun = (import.meta.env.VITE_STUN_URL as string) || "stun:stun.l.google.com:19302";

  // The server relays channelId as a STRING (String(channelId) in ws.mjs) while
  // VoicePanel passes us a number. Normalize both sides.
  private sameRoom(d: { channelId?: unknown }): boolean {
    return d.channelId == null || String(d.channelId) === String(this.channelId);
  }

  inRoom(): boolean {
    return this.channelId != null;
  }

  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  isVideoOn(): boolean {
    return (this.localStream?.getVideoTracks().some((t) => t.readyState === "live") ?? false);
  }

  on(type: string, fn: Handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(fn);
    return () => this.handlers.get(type)?.delete(fn);
  }

  private emit(type: string, data: unknown) {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of [...set]) fn(data);
  }

  private emitLocal() {
    this.emit("local", {
      stream: this.localStream,
      videoOn: this.isVideoOn(),
      muted: this.muted,
    } satisfies LocalMediaState);
  }

  private pcConfig(): RTCConfiguration {
    const iceServers: RTCIceServer[] = [{ urls: this.stun }];
    const turn = import.meta.env.VITE_TURN_URL as string | undefined;
    if (turn) {
      iceServers.push({
        urls: turn,
        username: (import.meta.env.VITE_TURN_USERNAME as string) || "",
        credential: (import.meta.env.VITE_TURN_CREDENTIAL as string) || "",
      });
    }
    return { iceServers };
  }

  private sendSignal(to: string, data: unknown) {
    if (this.channelId == null) return;
    chatSocket.send("voice:signal", { channelId: this.channelId, to, data });
  }

  private ensurePeer(peerId: string, name: string): Peer | null {
    const existing = this.peers.get(peerId);
    if (existing) {
      if (name) this.names.set(peerId, name);
      return existing;
    }
    if (!this.localStream || !this.myId || this.channelId == null) return null;
    const pc = new RTCPeerConnection(this.pcConfig());
    const peer: Peer = {
      pc,
      // Deterministic role: one side is polite (rolls its offer back on glare),
      // the other is impolite (ignores the colliding offer).
      polite: String(this.myId) < String(peerId),
      makingOffer: false,
      ignoreOffer: false,
      pendingCandidates: [],
      stream: null,
    };
    this.peers.set(peerId, peer);
    for (const track of this.localStream.getTracks()) pc.addTrack(track, this.localStream);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        const candidate = typeof e.candidate.toJSON === "function" ? e.candidate.toJSON() : e.candidate;
        this.sendSignal(peerId, { type: "candidate", candidate });
      }
    };
    pc.onnegotiationneeded = () => {
      void this.negotiate(peerId, peer);
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? peer.stream ?? new MediaStream([e.track]);
      if (!e.streams[0] && !stream.getTracks().includes(e.track)) stream.addTrack(e.track);
      peer.stream = stream;
      const notify = () => {
        this.emit("track", { peerId, name: this.names.get(peerId) || "Anon", stream });
      };
      if (!this.watchedTracks.has(e.track)) {
        this.watchedTracks.add(e.track);
        e.track.addEventListener("ended", notify);
        e.track.addEventListener("mute", notify);
        e.track.addEventListener("unmute", notify);
      }
      if (!this.watchedStreams.has(stream)) {
        this.watchedStreams.add(stream);
        stream.addEventListener("addtrack", notify);
        stream.addEventListener("removetrack", notify);
      }
      notify();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") this.dropPeer(peerId);
    };
    return peer;
  }

  private async negotiate(peerId: string, peer: Peer) {
    const pc = peer.pc;
    if (pc.signalingState !== "stable") return;
    try {
      peer.makingOffer = true;
      const offer = await pc.createOffer();
      if (pc.signalingState !== "stable") return;
      await pc.setLocalDescription(offer);
      this.sendSignal(peerId, { type: "offer", sdp: pc.localDescription ?? offer });
    } catch {
      /* negotiation raced — the next change or offer will retry */
    } finally {
      peer.makingOffer = false;
    }
  }

  private async flushCandidates(peer: Peer) {
    const pc = peer.pc;
    if (!pc.remoteDescription || !pc.remoteDescription.type) return;
    for (const c of peer.pendingCandidates.splice(0)) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        /* stale candidate from a rolled-back offer */
      }
    }
  }

  private async onSignal(from: string, data: any) {
    let peer: Peer | null | undefined = this.peers.get(from);
    if (!peer) {
      // Only an offer may introduce a new peer; other signals wait for it.
      if (data?.type !== "offer") return;
      peer = this.ensurePeer(from, this.names.get(from) || "Anon");
      if (peer) this.emit("member:joined", { id: from, name: this.names.get(from) || "Anon" });
    }
    if (!peer) return;
    const pc = peer.pc;
    try {
      if (data?.type === "offer") {
        const desc = new RTCSessionDescription(data.sdp);
        const collision = peer.makingOffer || pc.signalingState !== "stable";
        peer.ignoreOffer = !peer.polite && collision;
        if (peer.ignoreOffer) return;
        if (collision) {
          // Polite side: roll back our offer and accept theirs.
          await Promise.all([pc.setLocalDescription({ type: "rollback" }), pc.setRemoteDescription(desc)]);
        } else {
          await pc.setRemoteDescription(desc);
        }
        await this.flushCandidates(peer);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal(from, { type: "answer", sdp: pc.localDescription ?? answer });
      } else if (data?.type === "answer") {
        if (pc.signalingState !== "have-local-offer") return;
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        peer.ignoreOffer = false;
        await this.flushCandidates(peer);
      } else if (data?.type === "candidate" && data.candidate) {
        if (!pc.remoteDescription || !pc.remoteDescription.type) {
          peer.pendingCandidates.push(data.candidate);
        } else {
          await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
      }
    } catch {
      /* invalid or raced signaling — ignore, connection will recover */
    }
  }

  async join(channelId: number, name: string, selfId: string): Promise<void> {
    if (this.channelId === channelId) return; // already in this room
    if (this.channelId != null) this.leave();
    const gen = ++this.joinGen;

    let stream: MediaStream;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no media");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
    } catch {
      if (gen !== this.joinGen) return; // cancelled while the prompt was open
      throw new Error("Microphone access denied");
    }
    if (gen !== this.joinGen) {
      // leave() or a newer join() ran while we waited for the mic.
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.channelId = channelId;
    this.myId = selfId;
    this.names.clear();
    this.localStream = stream;

    let lastStatus: SocketStatus | null = null;
    const offStatus = chatSocket.subscribeStatus((s) => {
      const prev = lastStatus;
      lastStatus = s;
      // Reconnected: the server dropped our old voice membership with the old
      // socket. Rebuild the mesh with fresh connections.
      if (s === "open" && prev !== null && prev !== "open" && this.channelId === channelId) {
        for (const id of [...this.peers.keys()]) this.dropPeer(id);
        this.names.clear();
        this.emit("members", [{ id: selfId, name }]);
        chatSocket.send("voice:join", { channelId, name });
      }
    });

    this.offs = [
      offStatus,
      chatSocket.on("voice:members", (d: any) => {
        if (!this.sameRoom(d)) return;
        for (const m of d.members as VoiceMember[]) {
          if (m.id === this.myId) continue;
          this.names.set(m.id, m.name);
          this.ensurePeer(m.id, m.name); // negotiationneeded sends the offer
        }
      }),
      chatSocket.on("voice:presence", (d: any) => {
        if (!this.sameRoom(d)) return;
        const list = d.members as VoiceMember[];
        for (const m of list) if (m.id !== this.myId) this.names.set(m.id, m.name);
        // Drop peers that vanished from the room while we were away.
        const ids = new Set(list.map((m) => m.id));
        for (const id of [...this.peers.keys()]) if (!ids.has(id)) this.dropPeer(id);
        this.emit("members", list);
      }),
      chatSocket.on("voice:peer-joined", (d: any) => {
        if (!this.sameRoom(d)) return;
        if (d.id === this.myId) return;
        this.names.set(d.id, d.name);
        this.emit("member:joined", { id: d.id, name: d.name });
        this.ensurePeer(d.id, d.name);
      }),
      chatSocket.on("voice:peer-left", (d: any) => {
        if (!this.sameRoom(d)) return;
        if (d.id === this.myId) return;
        this.dropPeer(d.id);
      }),
      chatSocket.on("voice:signal", (d: any) => {
        if (!this.sameRoom(d)) return;
        void this.onSignal(d.from, d.data);
      }),
    ];

    this.muted = false;
    for (const t of stream.getAudioTracks()) t.enabled = true;
    chatSocket.send("voice:join", { channelId, name });
    this.emit("members", [{ id: selfId, name }]);
    this.emitLocal();
  }

  // Turn the camera on/off. Adds or removes the video track on every peer
  // connection; the resulting renegotiation sends fresh SDP to each peer.
  async setVideo(enabled: boolean): Promise<void> {
    if (this.channelId == null || !this.localStream) throw new Error("Not in a room");
    if (enabled === this.isVideoOn()) return;
    if (enabled) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera not supported");
      let cam: MediaStream;
      try {
        cam = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch {
        throw new Error("Camera access denied");
      }
      if (this.channelId == null || !this.localStream) {
        cam.getTracks().forEach((t) => t.stop());
        return;
      }
      for (const track of cam.getVideoTracks()) {
        this.localStream.addTrack(track);
        for (const peer of this.peers.values()) peer.pc.addTrack(track, this.localStream);
      }
      this.emitLocal();
    } else {
      for (const track of this.localStream.getVideoTracks()) {
        for (const peer of this.peers.values()) {
          const sender = peer.pc.getSenders().find((s) => s.track === track);
          if (sender) {
            try {
              peer.pc.removeTrack(sender);
            } catch {
              /* connection already closing */
            }
          }
        }
        this.localStream.removeTrack(track);
        track.stop();
      }
      this.emitLocal();
    }
  }

  dropPeer(peerId: string) {
    const peer = this.peers.get(peerId);
    if (peer) {
      this.peers.delete(peerId);
      try {
        peer.pc.onicecandidate = null;
        peer.pc.onnegotiationneeded = null;
        peer.pc.ontrack = null;
        peer.pc.onconnectionstatechange = null;
        peer.pc.close();
      } catch {
        /* already closed */
      }
    }
    this.names.delete(peerId);
    this.emit("peer:left", { id: peerId });
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    for (const t of this.localStream?.getAudioTracks() ?? []) t.enabled = !muted;
    this.emitLocal();
  }

  isMuted(): boolean {
    return this.muted;
  }

  leave() {
    this.joinGen += 1; // cancel any join() still waiting for the mic
    for (const peerId of [...this.peers.keys()]) {
      const peer = this.peers.get(peerId);
      if (peer) {
        try {
          peer.pc.close();
        } catch {
          /* already closed */
        }
      }
    }
    this.peers.clear();
    this.names.clear();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    if (this.channelId != null) chatSocket.send("voice:leave", { channelId: this.channelId });
    this.channelId = null;
    this.myId = null;
    this.muted = false;
    this.offs.forEach((off) => off());
    this.offs = [];
    this.emit("members", []);
    this.emitLocal();
  }
}

export const voiceManager = new VoiceManager();
