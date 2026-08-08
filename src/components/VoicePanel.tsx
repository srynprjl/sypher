// Anonymous voice room panel — a floating card inside the chat panel.
// Joins the room through voiceManager (WebRTC mesh over the WS voice rooms),
// lists who's in, toggles mute, and renders remote audio streams.
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, X } from "lucide-react";
import { voiceManager } from "../lib/voice";
import { useSocketStatus } from "../lib/socket";

interface Props {
  channelId: number;
  channelName: string;
  selfName: string;
  selfId: string;
  onClose: () => void;
}

interface RemoteStream {
  peerId: string;
  name: string;
  stream: MediaStream;
}

export default function VoicePanel({ channelId, channelName, selfName, selfId, onClose }: Props) {
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const [remotes, setRemotes] = useState<RemoteStream[]>([]);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(true);
  const joinedRef = useRef(false);
  const joinedChannelRef = useRef<number | null>(null);
  const wsStatus = useSocketStatus();

  useEffect(() => {
    // Switching channels while open → leave the old room first.
    if (joinedRef.current && joinedChannelRef.current !== channelId) voiceManager.leave();
    joinedRef.current = true;
    joinedChannelRef.current = channelId;
    setError(null);
    setConnecting(true);
    setRemotes([]);

    void voiceManager
      .join(channelId, selfName, selfId)
      .then(() => setConnecting(false))
      .catch((err: Error) => {
        setError(err.message || "Could not join voice room");
        setConnecting(false);
      });

    const offs = [
      voiceManager.on("members", (d) => setMembers((d as { id: string; name: string }[]) ?? [])),
      voiceManager.on("peer:left", (d) => {
        const ev = d as { id: string };
        setMembers((m) => m.filter((x) => x.id !== ev.id));
        setRemotes((r) => r.filter((x) => x.peerId !== ev.id));
      }),
      voiceManager.on("track", (d) => {
        const ev = d as RemoteStream;
        setRemotes((r) => [...r.filter((x) => x.peerId !== ev.peerId), ev]);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [channelId, selfName, selfId]);

  // Leaving the page (or closing the panel) leaves the room and stops the mic.
  useEffect(() => {
    return () => {
      voiceManager.leave();
      joinedRef.current = false;
      joinedChannelRef.current = null;
    };
  }, []);

  const leave = () => {
    voiceManager.leave();
    joinedRef.current = false;
    joinedChannelRef.current = null;
    onClose();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    voiceManager.setMuted(next);
  };

  return (
    <div className="panel-glass absolute bottom-16 right-4 z-30 w-72 max-w-[calc(100%-2rem)] overflow-hidden">
      <div className="flex items-center gap-2 border-b border-edge/60 bg-void/40 px-4 py-3">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent text-white">
          <Mic className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">Voice · {channelName}</p>
          <p className="text-[11px] text-dim">
            {error
              ? "Not connected"
              : connecting || wsStatus !== "open"
                ? "Connecting…"
                : `${members.length} in voice`}
          </p>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>

      {error ? (
        <p className="px-4 py-3 text-xs text-danger">{error}</p>
      ) : (
        <ul className="max-h-44 overflow-y-auto px-2 py-2">
          {(members.length ? members : [{ id: selfId, name: `${selfName} (you)` }]).map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink">
              <span className="h-2 w-2 shrink-0 rounded-full bg-online" />
              <span className="truncate">{m.name}</span>
              {m.id === selfId && <span className="ml-auto text-[10px] uppercase tracking-wide text-faint">you</span>}
            </li>
          ))}
        </ul>
      )}

      {/* Remote audio — autoplays each incoming stream */}
      {remotes.map((r) => (
        <audio key={r.peerId} autoPlay className="hidden" ref={(el) => { if (el) el.srcObject = r.stream; }} />
      ))}

      <div className="flex items-center gap-2 border-t border-edge/60 bg-void/40 px-4 py-3">
        <button
          onClick={toggleMute}
          title={muted ? "Unmute" : "Mute"}
          className={`grid h-9 w-9 place-items-center rounded-xl transition-colors ${
            muted ? "bg-danger text-white" : "bg-panel2 text-ink hover:bg-panel"
          }`}
        >
          {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <span className="min-w-0 flex-1 truncate text-xs text-dim">{muted ? "Muted" : "Speaking live"}</span>
        <button
          onClick={leave}
          title="Leave voice room"
          className="inline-flex items-center gap-1.5 rounded-xl bg-danger px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110"
        >
          <PhoneOff className="h-3.5 w-3.5" /> Leave
        </button>
      </div>
    </div>
  );
}
