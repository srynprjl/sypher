// Anonymous voice & video room panel — a floating card inside the chat panel.
// Joins the room through voiceManager (WebRTC mesh over the WS voice rooms),
// lists who's in, toggles mic + camera, and renders remote audio/video streams.
import { useEffect, useState } from "react";
import { Mic, MicOff, PhoneOff, Video, VideoOff, X } from "lucide-react";
import { voiceManager, type LocalMediaState, type VoiceMember } from "../lib/voice";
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

// A remote stream shows video only while it has a live, unmuted video track.
function hasVideo(stream: MediaStream): boolean {
  return stream.getVideoTracks().some((t) => t.readyState === "live" && !t.muted);
}

function attachStream(el: HTMLMediaElement | null, stream: MediaStream | null) {
  if (!el) return;
  if (el.srcObject !== stream) el.srcObject = stream;
  if (stream) void el.play().catch(() => {});
}

export default function VoicePanel({ channelId, channelName, selfName, selfId, onClose }: Props) {
  const [members, setMembers] = useState<VoiceMember[]>([]);
  const [remotes, setRemotes] = useState<RemoteStream[]>([]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(true);
  const wsStatus = useSocketStatus();

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setNotice(null);
    setConnecting(true);
    setRemotes([]);
    setMembers([]);
    setLocalStream(null);
    setVideoOn(false);
    setMuted(false);

    const offs = [
      voiceManager.on("members", (d) => setMembers((d as VoiceMember[]) ?? [])),
      voiceManager.on("peer:left", (d) => {
        const ev = d as { id: string };
        setMembers((m) => m.filter((x) => x.id !== ev.id));
        setRemotes((r) => r.filter((x) => x.peerId !== ev.id));
      }),
      voiceManager.on("track", (d) => {
        const ev = d as RemoteStream;
        setRemotes((r) => [...r.filter((x) => x.peerId !== ev.peerId), ev]);
      }),
      voiceManager.on("local", (d) => {
        const ev = d as LocalMediaState;
        setLocalStream(ev.stream);
        setVideoOn(ev.videoOn);
        setMuted(ev.muted);
      }),
    ];

    void voiceManager
      .join(channelId, selfName, selfId)
      .then(() => {
        if (cancelled) return;
        setConnecting(false);
        setLocalStream(voiceManager.getLocalStream());
        setVideoOn(voiceManager.isVideoOn());
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message || "Could not join voice room");
        setConnecting(false);
      });

    return () => {
      cancelled = true;
      offs.forEach((off) => off());
    };
  }, [channelId, selfName, selfId]);

  // Leaving the page (or closing the panel) leaves the room and stops the mic.
  useEffect(() => {
    return () => {
      voiceManager.leave();
    };
  }, []);

  const leave = () => {
    voiceManager.leave();
    onClose();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    voiceManager.setMuted(next);
  };

  const toggleVideo = async () => {
    setCameraBusy(true);
    setNotice(null);
    try {
      await voiceManager.setVideo(!videoOn);
      setVideoOn(voiceManager.isVideoOn());
    } catch (err) {
      setNotice((err as Error).message || "Could not start the camera");
    } finally {
      setCameraBusy(false);
    }
  };

  const selfHasVideo = Boolean(localStream && videoOn && localStream.getVideoTracks().some((t) => t.readyState === "live"));
  const anyVideo = selfHasVideo || remotes.some((r) => hasVideo(r.stream));

  return (
    <div className="panel-glass absolute bottom-16 right-4 z-30 w-80 max-w-[calc(100%-2rem)] overflow-hidden">
      <div className="flex items-center gap-2 border-b border-edge/60 bg-void/40 px-4 py-3">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent text-white">
          {videoOn ? <Video className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">Voice &amp; video · {channelName}</p>
          <p className="text-[11px] text-dim">
            {error
              ? "Not connected"
              : connecting || wsStatus !== "open"
                ? "Connecting…"
                : `${members.length} in room`}
          </p>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>

      {error ? (
        <p className="px-4 py-3 text-xs text-danger">{error}</p>
      ) : (
        <>
          {anyVideo && (
            <div className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto border-b border-edge/60 bg-void/30 p-2">
              {selfHasVideo && localStream && (
                <div className="relative overflow-hidden rounded-xl bg-void">
                  <video
                    autoPlay
                    playsInline
                    muted
                    className="h-28 w-full -scale-x-100 object-cover"
                    ref={(el) => {
                      attachStream(el, localStream);
                      if (el) el.muted = true;
                    }}
                  />
                  <span className="absolute bottom-1 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    You
                  </span>
                </div>
              )}
              {remotes.map((r) =>
                hasVideo(r.stream) ? (
                  <div key={r.peerId} className="relative overflow-hidden rounded-xl bg-void">
                    <video
                      autoPlay
                      playsInline
                      muted
                      className="h-28 w-full object-cover"
                      ref={(el) => {
                        attachStream(el, r.stream);
                        if (el) el.muted = true;
                      }}
                    />
                    <span className="absolute bottom-1 left-1.5 max-w-[calc(100%-0.75rem)] truncate rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {r.name}
                    </span>
                  </div>
                ) : null,
              )}
            </div>
          )}

          <ul className="max-h-44 overflow-y-auto px-2 py-2">
            {(members.length ? members : [{ id: selfId, name: `${selfName} (you)` }]).map((m) => (
              <li key={m.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink">
                <span className="h-2 w-2 shrink-0 rounded-full bg-online" />
                <span className="truncate">{m.name}</span>
                {m.id === selfId && <span className="ml-auto text-[10px] uppercase tracking-wide text-faint">you</span>}
              </li>
            ))}
          </ul>

          {notice && <p className="px-4 pb-2 text-[11px] text-danger">{notice}</p>}

          {/* Remote audio — autoplays each incoming stream */}
          {remotes.map((r) => (
            <audio key={r.peerId} autoPlay className="hidden" ref={(el) => attachStream(el, r.stream)} />
          ))}
        </>
      )}

      <div className="flex items-center gap-2 border-t border-edge/60 bg-void/40 px-4 py-3">
        <button
          onClick={toggleMute}
          title={muted ? "Unmute microphone" : "Mute microphone"}
          className={`grid h-9 w-9 place-items-center rounded-xl transition-colors ${
            muted ? "bg-danger text-white" : "bg-panel2 text-ink hover:bg-panel"
          }`}
        >
          {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          onClick={() => void toggleVideo()}
          disabled={cameraBusy || Boolean(error) || connecting}
          title={videoOn ? "Turn camera off" : "Turn camera on"}
          className={`grid h-9 w-9 place-items-center rounded-xl transition-colors disabled:opacity-50 ${
            videoOn ? "bg-accent text-white" : "bg-panel2 text-ink hover:bg-panel"
          }`}
        >
          {videoOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
        </button>
        <span className="min-w-0 flex-1 truncate text-xs text-dim">
          {muted ? "Mic muted" : videoOn ? "Camera on" : "Speaking live"}
        </span>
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
