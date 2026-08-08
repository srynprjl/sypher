// Anonymous voice chat — WebRTC mesh over the Sypher WebSocket.
//
// How it works:
//   1. join() requests mic access, then sends `voice:join` on the socket.
//   2. The server answers with `voice:members` (who's already in the room) and
//      tells everyone else we joined (`voice:peer-joined`).
//   3. Convention: the NEWEST member initiates. We create an RTCPeerConnection
//      per existing member, add our mic track, send an SDP offer via
//      `voice:signal {to: peerId, data: {type:'offer', sdp}}`.
//   4. Peers answer; both sides exchange ICE candidates. Remote audio streams
//      are surfaced through the `track` event so the UI can render <audio>.
//   5. leave() closes every connection and tells the room we're gone.
//
// Mesh = each pair has its own connection: fine for small anon rooms (2–6).
// STUN comes from VITE_STUN_URL (defaults to Google's public STUN). For rooms
// with hard NATs behind symmetric NAT you may want VITE_TURN_URL with TURN
// credentials — see docs.

import { chatSocket } from "./socket";

export interface VoiceMember {
  id: string;
  name: string;
}

type Handler = (data: unknown) => void;

class VoiceManager {
  private pcs = new Map<string, RTCPeerConnection>(); // peerId -> connection
  private names = new Map<string, string>(); // peerId -> display name
  private localStream: MediaStream | null = null;
  private channelId: number | null = null;
  private myId: string | null = null; // our session id (guest uuid or u:<userId>)
  private myName = "";
  private handlers = new Map<string, Set<Handler>>();
  private offs: (() => void)[] = [];

  private stun = (import.meta.env.VITE_STUN_URL as string) || "stun:stun.l.google.com:19302";

  // The server relays channelId as a STRING (String(channelId) in ws.mjs) while
  // VoicePanel passes us a number. A strict !== compare drops EVERY voice event
  // (members/signal/peer-joined…), so nobody ever connects — normalize both sides.
  private sameRoom(d: { channelId?: unknown }): boolean {
    return d.channelId == null || String(d.channelId) === String(this.channelId);
  }

  inRoom(): boolean {
    return this.channelId != null;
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

  private ensurePeer(peerId: string, name: string): RTCPeerConnection | null {
    if (this.pcs.has(peerId)) return this.pcs.get(peerId)!;
    if (!this.localStream) return null;
    const pc = new RTCPeerConnection(this.pcConfig());
    this.pcs.set(peerId, pc);
    this.names.set(peerId, name);
    for (const track of this.localStream.getTracks()) pc.addTrack(track, this.localStream);

    pc.onicecandidate = (e) => {
      if (e.candidate && this.channelId != null) {
        chatSocket.send("voice:signal", { to: peerId, data: { type: "candidate", candidate: e.candidate } });
      }
    };
    pc.ontrack = (e) => {
      this.emit("track", { peerId, name, stream: e.streams[0] });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") this.dropPeer(peerId);
    };
    return pc;
  }

  async join(channelId: number, name: string, selfId: string): Promise<void> {
    if (this.channelId != null) return; // already in a room
    this.channelId = channelId;
    this.myId = selfId;
    this.names.clear();
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
    } catch {
      this.channelId = null;
      this.myId = null;
      throw new Error("Microphone access denied");
    }

    this.myName = name; // set before subscribeStatus (it fires immediately)
    this.offs = [
      chatSocket.on("voice:members", (d: any) => {
        if (!this.sameRoom(d)) return;
        for (const m of d.members as VoiceMember[]) {
          if (m.id === this.myId) continue; // that's us
          this.ensurePeer(m.id, m.name);
          void this.sendOffer(m.id);
        }
      }),
      // The server broadcasts the full room on every join/leave — the UI uses
      // this for the member list.
      chatSocket.on("voice:presence", (d: any) => {
        if (!this.sameRoom(d)) return;
        const list = d.members as VoiceMember[];
        for (const m of list) if (m.id !== this.myId && !this.names.has(m.id)) this.names.set(m.id, m.name);
        this.emit("members", list);
      }),
      chatSocket.on("voice:peer-joined", (d: any) => {
        if (!this.sameRoom(d)) return;
        this.names.set(d.id, d.name);
        this.emit("member:joined", { id: d.id, name: d.name });
      }),
      chatSocket.on("voice:peer-left", (d: any) => {
        if (!this.sameRoom(d)) return;
        this.dropPeer(d.id);
      }),
      chatSocket.on("voice:signal", (d: any) => {
        if (!this.sameRoom(d)) return;
        void this.onSignal(d.from, d.data);
      }),
      // The WS hub drops voice membership when a socket reconnects; re-register
      // so the mesh rebuilds itself (the server re-sends voice:members -> offers).
      chatSocket.subscribeStatus((s) => {
        if (s === "open" && this.channelId != null) {
          chatSocket.send("voice:join", { channelId: this.channelId, name: this.myName });
        }
      }),
    ];

    chatSocket.send("voice:join", { channelId, name });
    this.emit("members", this.voiceMembers());
  }

  private voiceMembers(): VoiceMember[] {
    return [...this.names.entries()].map(([id, name]) => ({ id, name }));
  }

  private async sendOffer(peerId: string) {
    const pc = this.pcs.get(peerId);
    if (!pc) return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      chatSocket.send("voice:signal", { to: peerId, data: { type: "offer", sdp: offer } });
    } catch {
      /* negotiation raced — peer will retry on next signal */
    }
  }

  private async onSignal(from: string, data: any) {
    const pc = this.ensurePeer(from, this.names.get(from) || "Anon");
    if (!pc) return;
    try {
      if (data?.type === "offer") {
        // Glare: if we initiated an offer at the same moment (near-simultaneous
        // joins), roll our local offer back and answer the incoming one instead.
        if (pc.signalingState === "have-local-offer") {
          await pc.setLocalDescription({ type: "rollback" });
        }
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        chatSocket.send("voice:signal", { to: from, data: { type: "answer", sdp: answer } });
      } else if (data?.type === "answer") {
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
      } else if (data?.type === "candidate" && data.candidate && pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
      }
    } catch {
      /* invalid or raced signaling — ignore, connection will recover */
    }
  }

  dropPeer(peerId: string) {
    const pc = this.pcs.get(peerId);
    if (pc) {
      pc.close();
      this.pcs.delete(peerId);
    }
    this.names.delete(peerId);
    this.emit("peer:left", { id: peerId });
  }

  setMuted(muted: boolean) {
    for (const t of this.localStream?.getAudioTracks() ?? []) t.enabled = !muted;
  }

  isMuted(): boolean {
    return (this.localStream?.getAudioTracks()[0]?.enabled ?? true) === false;
  }

  leave() {
    for (const pc of this.pcs.values()) pc.close();
    this.pcs.clear();
    this.names.clear();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    if (this.channelId != null) chatSocket.send("voice:leave", { channelId: this.channelId });
    this.channelId = null;
    this.myId = null;
    this.myName = "";
    this.offs.forEach((off) => off());
    this.offs = [];
  }
}

export const voiceManager = new VoiceManager();
