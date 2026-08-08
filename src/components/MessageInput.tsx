// Message composer — text + media.
//   🙂 emoji picker (emoji-picker-react)
//   GIF tab   (Giphy search — needs VITE_GIPHY_API_KEY; hidden note if unset)
//   📎 attach (images are re-compressed client-side via canvas, other files
//              upload as-is; everything lands in UPLOAD_DIR or ./uploads)
//   🎙 voice  (MediaRecorder → uploads a webm voice note)
// Sends {content, display_name, attachment?} through the parent's onSend,
// which owns the TanStack send mutation + cooldown handling.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { FileUp, ImagePlus, Loader2, Mic, MicOff, Send, Smile, User, X } from "lucide-react";
import { useApp } from "../lib/store";
import { readPrefs, THEMES } from "../lib/theme";

// The emoji picker is the single heaviest dependency (~600 KB) and is only
// needed while the popover is open — code-split it so it loads on first use
// instead of shipping in the main bundle (keeps the chat snappy).
const EmojiPicker = lazy(() => import("emoji-picker-react"));
import Modal from "./Modal";
import { compressImage, formatBytes, remoteToFile, startVoiceRecording } from "../lib/media";
import { uploadFile } from "../lib/api";
import type { Attachment } from "../lib/types";

const MAX = 4000;
const GIPHY_KEY = (import.meta.env.VITE_GIPHY_API_KEY as string) || "";

interface Props {
  channelName: string;
  channelId: number;
  cooldown: number;
  replyTo: { id: number; display_name: string; content: string } | null;
  onClearReply: () => void;
  onSend: (content: string, displayName: string, attachment?: Attachment | null) => Promise<void>;
  onTyping?: () => void;
  disabled?: boolean;
}

export default function MessageInput({ channelName, channelId, cooldown, replyTo, onClearReply, onSend, onTyping, disabled }: Props) {
  const { name, setName, user } = useApp();
  const [text, setText] = useState("");
  const [anon, setAnon] = useState(!(user?.username || name));
  const [wait, setWait] = useState(0);
  const [sending, setSending] = useState(false);
  const [askName, setAskName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [pending, setPending] = useState<Attachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"emoji" | "gif">("emoji");
  const [gifQuery, setGifQuery] = useState("");
  const [gifResults, setGifResults] = useState<any[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<{ stop: () => void; done: Promise<{ blob: Blob; mime: string } | null> } | null>(null);
  const anonTouched = useRef(false);

  // If a display name appears (onboarding pick or login), stop defaulting to
  // "Anon" unless the user explicitly chose to stay anonymous.
  useEffect(() => {
    if (!anonTouched.current && (user?.username || name).trim()) setAnon(false);
  }, [user, name]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait((w) => (w > 0 ? w - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [wait]);

  // Recording timer display.
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  const displayName = user?.username || name;
  const effectiveName = anon ? "Anon" : displayName.trim() || "Anon";

  async function handleSend() {
    const content = text.trim();
    if ((!content && !pending) || disabled || sending || uploading) return;
    if (!anon && !name.trim()) {
      setAskName(true);
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSend(content, effectiveName, pending);
      setText("");
      setPending(null);
      setWait(cooldown);
      taRef.current?.focus();
    } catch (err) {
      const anyErr = err as { status?: number; data?: { retryAfter?: number }; message?: string };
      if (anyErr?.status === 429) setWait(anyErr.data?.retryAfter ?? cooldown);
      else setError(anyErr?.message || "Could not send");
    } finally {
      setSending(false);
    }
  }

  // ── attach: images compressed client-side, everything else raw ─────
  async function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !channelId) return;
    setUploading(true);
    setError(null);
    try {
      const optimized = await compressImage(file);
      const att = await uploadFile(optimized ?? file, channelId);
      setPending(att);
    } catch (err) {
      setError((err as Error)?.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  // ── voice: tap to start, tap again (or 60s) to stop & send ─────────
  async function handleVoice() {
    if (recRef.current) {
      recRef.current.stop();
      return;
    }
    setError(null);
    setRecSeconds(0);
    const rec = await startVoiceRecording();
    if (!rec) {
      setError("Microphone unavailable — check permissions");
      return;
    }
    recRef.current = rec;
    setRecording(true);
    const result = await rec.done;
    recRef.current = null;
    setRecording(false);
    if (!result || !channelId) return;
    try {
      const file = new File([result.blob], `voice-${Date.now()}.webm`, { type: result.mime });
      const att = await uploadFile(file, channelId);
      setPending(att);
    } catch (err) {
      setError((err as Error)?.message || "Voice note failed");
    }
  }

  // ── GIF search + direct send ───────────────────────────────────────
  const searchGifs = useCallback(async (q: string) => {
    if (!GIPHY_KEY || !q.trim()) {
      setGifResults([]);
      return;
    }
    setGifLoading(true);
    try {
      const res = await fetch(
        `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY}&q=${encodeURIComponent(q.trim())}&limit=18&rating=pg`
      );
      const data = await res.json();
      setGifResults(Array.isArray(data.data) ? data.data : []);
    } catch {
      setGifResults([]);
    } finally {
      setGifLoading(false);
    }
  }, []);

  async function sendGif(g: any) {
    const url = g?.images?.fixed_height?.url || g?.images?.original?.url;
    if (!url || !channelId) return;
    setUploading(true);
    setError(null);
    setPickerOpen(false);
    try {
      const file = await remoteToFile(url, `gif-${g.id}.gif`, "image/gif");
      if (!file) throw new Error("Could not fetch that GIF");
      const att = await uploadFile(file, channelId);
      await onSend("", effectiveName, att);
      setWait(cooldown);
    } catch (err) {
      setError((err as Error)?.message || "GIF failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="px-3 pb-3 sm:pb-4">
      {/* compose settings row */}
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs">
        <button
          onClick={() => {
            anonTouched.current = true;
            setAnon((a) => !a);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium transition-colors ${
            anon ? "bg-panel2 text-ink" : "bg-accent/20 text-accent hover:bg-accent/30"
          }`}
          title="Toggle between anonymous and your display name"
        >
          <User className="h-3.5 w-3.5" />
          {anon ? "Sending as Anon" : `As ${displayName.trim() || "?"}`}
        </button>
        {!anon && !user && (
          <button
            onClick={() => {
              setDraftName(name);
              setAskName(true);
            }}
            className="rounded-lg px-2 py-1 font-medium text-dim transition-colors hover:text-ink"
          >
            set name
          </button>
        )}
        <span className={`ml-auto tabular-nums text-[11px] text-faint ${text.length > MAX - 200 ? "text-gold" : ""}`}>
          {text.length}/{MAX}
        </span>
        {wait > 0 && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-gold/15 px-2 py-0.5 font-semibold text-gold">
            ⏳ {wait}s
          </span>
        )}
        {error && <span className="rounded-lg bg-danger/15 px-2 py-0.5 font-semibold text-danger">{error}</span>}
      </div>

      {replyTo && (
        <div className="mb-1.5 inline-flex max-w-full items-center gap-2 rounded-xl border border-edge/60 bg-panel2 px-3 py-1.5 text-xs">
          <span className="truncate text-dim">
            Replying to <span className="font-semibold text-accent">{replyTo.display_name}</span>:{" "}
            <span className="line-clamp-1 text-faint">{replyTo.content}</span>
          </span>
          <button onClick={onClearReply} className="shrink-0 rounded p-0.5 text-faint hover:text-ink">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* pending attachment chip */}
      {pending && (
        <div className="mb-1.5 inline-flex max-w-full items-center gap-2 rounded-xl border border-edge/60 bg-panel2 px-3 py-1.5 text-xs">
          {pending.kind === "image" ? (
            <img src={pending.url} alt="" className="h-8 w-8 rounded-lg object-cover" />
          ) : pending.kind === "audio" ? (
            <Mic className="h-4 w-4 text-accent" />
          ) : (
            <FileUp className="h-4 w-4 text-accent" />
          )}
          <span className="max-w-[60%] truncate text-dim">
            {pending.kind === "image" ? "Image" : pending.kind === "audio" ? "Voice note" : "File"} · {pending.name} ·{" "}
            {formatBytes(pending.size)}
          </span>
          <button onClick={() => setPending(null)} className="shrink-0 rounded p-0.5 text-faint hover:text-ink">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* input box */}
      <div
        className={`relative flex items-end gap-1 rounded-2xl border border-edge/70 bg-inputbg px-3 py-1.5 transition focus-within:border-accent/60 focus-within:shadow-input ${
          disabled || wait > 0 ? "opacity-50" : ""
        }`}
      >
        {/* attach (images + files) */}
        <input ref={fileRef} type="file" accept="image/*,video/*,audio/*,.pdf,.zip,.txt,.json" className="hidden" onChange={(e) => void handleFilePicked(e)} />
        <button
          title="Attach a file or image (images are compressed)"
          onClick={() => fileRef.current?.click()}
          disabled={uploading || !channelId}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-dim transition-colors hover:bg-panel2"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
        </button>

        <textarea
          ref={taRef}
          value={text}
          maxLength={MAX}
          rows={Math.min(6, Math.max(1, Math.ceil(text.length / 80)))}
          placeholder={`Message #${channelName || "channel"}`}
          disabled={disabled || wait > 0}
          onChange={(e) => {
            setText(e.target.value);
            if (onTyping) onTyping();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          className="min-h-[32px] flex-1 resize-none bg-transparent px-1 text-sm leading-5 text-ink outline-none placeholder:text-faint"
        />

        {/* voice message */}
        <button
          title={recording ? "Stop & send voice note" : "Record a voice note (max 60s)"}
          onClick={() => void handleVoice()}
          disabled={!channelId}
          className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-colors ${
            recording ? "bg-danger text-white" : "text-dim hover:bg-panel2"
          }`}
        >
          {recording ? (
            <>
              <MicOff className="h-4 w-4" />
              <span className="absolute -top-1.5 -right-1.5 rounded-md bg-danger px-1 text-[8px] font-bold text-white">
                {recSeconds}
              </span>
            </>
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </button>

        {/* emoji + GIF */}
        <button
          title="Emoji & GIFs"
          onClick={() => {
            setPickerOpen((v) => !v);
            setPickerTab("emoji");
          }}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-colors ${
            pickerOpen ? "bg-panel2 text-ink" : "text-dim hover:bg-panel2"
          }`}
        >
          <Smile className="h-5 w-5" />
        </button>

        {/* send — mobile only (desktop sends with Enter); icon-only */}
        <button
          title="Send message"
          onClick={() => void handleSend()}
          disabled={(!text.trim() && !pending) || disabled || wait > 0 || sending}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent text-white transition enabled:hover:brightness-110 disabled:opacity-40 sm:hidden"
        >
          <Send className="h-4 w-4" />
        </button>

        {/* emoji/GIF popover */}
        {pickerOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setPickerOpen(false)} />
            <div className="panel-glass absolute bottom-[calc(100%+8px)] right-0 z-50 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden">
              <div className="flex gap-1 border-b border-edge/60 bg-void/40 p-1.5">
                <button
                  onClick={() => setPickerTab("emoji")}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    pickerTab === "emoji" ? "bg-accent/15 text-accent" : "text-dim hover:text-ink"
                  }`}
                >
                  Emoji
                </button>
                <button
                  onClick={() => setPickerTab("gif")}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    pickerTab === "gif" ? "bg-accent/15 text-accent" : "text-dim hover:text-ink"
                  }`}
                >
                  GIF
                </button>
              </div>
              {pickerTab === "emoji" ? (
                <Suspense fallback={<p className="p-4 text-center text-xs text-dim">Loading emoji…</p>}>
                  <EmojiPicker
                    onEmojiClick={(e) => setText((t) => t + (e as { emoji: string }).emoji)}
                    height={300}
                    width="100%"
                    theme={(THEMES.find((t) => t.id === readPrefs().theme)?.dark ? "dark" : "light") as never}
                    previewConfig={{ showPreview: false }}
                    skinTonesDisabled
                  />
                </Suspense>
              ) : GIPHY_KEY ? (
                <div className="p-2">
                  <input
                    autoFocus
                    value={gifQuery}
                    onChange={(e) => {
                      setGifQuery(e.target.value);
                      void searchGifs(e.target.value);
                    }}
                    placeholder="Search GIFs…"
                    className="input !py-1.5 text-sm"
                  />
                  <div className="mt-2 grid max-h-64 grid-cols-3 gap-1.5 overflow-y-auto">
                    {gifLoading && <p className="col-span-3 py-4 text-center text-xs text-dim">Searching…</p>}
                    {!gifLoading && gifResults.length === 0 && (
                      <p className="col-span-3 py-4 text-center text-xs text-dim">
                        {gifQuery ? "No results" : "Type to search Giphy"}
                      </p>
                    )}
                    {gifResults.map((g) => (
                      <button
                        key={g.id}
                        onClick={() => void sendGif(g)}
                        className="overflow-hidden rounded-lg border border-edge/50 transition hover:border-accent/60"
                      >
                        <img
                          src={g.images?.fixed_height?.url}
                          alt={g.title || "gif"}
                          loading="lazy"
                          className="h-16 w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="p-4 text-center text-xs text-dim">
                  Add <code className="rounded bg-panel2 px-1">VITE_GIPHY_API_KEY</code> to enable GIF search.
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {/* name chooser (shadcn Dialog via the app Modal) */}
      <Modal
        open={askName}
        onClose={() => setAskName(false)}
        title="What should people call you?"
        subtitle="Pick a display name, or stay anonymous. You can change it anytime."
      >
        <input
          autoFocus
          value={draftName}
          maxLength={32}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && draftName.trim()) {
              setName(draftName.trim().slice(0, 32));
              setAnon(false);
              setAskName(false);
            }
          }}
          placeholder="Your name"
          className="input"
        />
        <div className="mt-4 flex items-center gap-2">
          <button
            onClick={() => {
              setName(draftName.trim().slice(0, 32));
              setAnon(false);
              setAskName(false);
            }}
            disabled={!draftName.trim()}
            className="btn-primary flex-1"
          >
            Use this name
          </button>
          <button
            onClick={() => {
              anonTouched.current = true;
              setName("");
              setAnon(true);
              setAskName(false);
            }}
            className="btn-ghost"
          >
            Stay Anon
          </button>
        </div>
      </Modal>
    </div>
  );
}
