import { useEffect, useRef, useState } from "react";
import { Send, User, X } from "lucide-react";
import { useApp } from "../lib/store";

const MAX = 4000;

interface Props {
  channelName: string;
  cooldown: number;
  replyTo: { id: number; display_name: string; content: string } | null;
  onClearReply: () => void;
  onSend: (content: string, displayName: string) => Promise<void>;
  onTyping?: () => void;
  disabled?: boolean;
}

export default function MessageInput({ channelName, cooldown, replyTo, onClearReply, onSend, onTyping, disabled }: Props) {
  const { name, setName } = useApp();
  const [text, setText] = useState("");
  const [anon, setAnon] = useState(!name);
  const [wait, setWait] = useState(0);
  const [sending, setSending] = useState(false);
  const [askName, setAskName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait((w) => (w > 0 ? w - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [wait]);

  const effectiveName = anon ? "Anon" : name.trim() || "Anon";

  async function handleSend() {
    const content = text.trim();
    if (!content || disabled || sending) return;
    if (!anon && !name.trim()) {
      setAskName(true);
      return;
    }
    setSending(true);
    try {
      await onSend(content, effectiveName);
      setText("");
      setWait(cooldown);
      taRef.current?.focus();
    } catch (err) {
      const anyErr = err as { status?: number; data?: { retryAfter?: number } };
      if (anyErr?.status === 429) setWait(anyErr.data?.retryAfter ?? cooldown);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="px-4 pb-3">
      {replyTo && (
        <div className="mb-2 inline-flex max-w-full items-center gap-2 rounded-t-lg border border-b-0 border-edge bg-panel2 px-3 py-1.5 text-xs">
          <span className="truncate text-dim">
            Replying to <span className="font-semibold text-accent">{replyTo.display_name}</span>:{" "}
            <span className="line-clamp-1 text-faint">{replyTo.content}</span>
          </span>
          <button onClick={onClearReply} className="shrink-0 rounded p-0.5 text-faint hover:text-ink">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div
        className={`rounded-2xl border bg-panel2 transition focus-within:border-accent/50 focus-within:ring-2 focus-within:ring-accent/15 ${
          disabled ? "border-edge opacity-50" : "border-edge"
        }`}
      >
        <textarea
          ref={taRef}
          value={text}
          maxLength={MAX}
          rows={Math.min(6, Math.max(1, Math.ceil(text.length / 90)))}
          placeholder={`Message #${channelName || "channel"}${wait > 0 ? ` — slow down, ${wait}s` : ""}`}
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
          className="w-full resize-none bg-transparent px-4 pb-1 pt-3 text-sm text-ink outline-none placeholder:text-faint"
        />
        <div className="flex items-center gap-2 px-3 pb-2.5">
          <button
            onClick={() => setAnon((a) => !a)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
              anon ? "bg-dim/20 text-ink" : "bg-accent/15 text-accent"
            }`}
            title="Toggle between anonymous and your display name"
          >
            <User className="h-3 w-3" />
            {anon ? "Sending as Anon" : `As ${name.trim() || "?"}`}
          </button>

          {!anon && (
            <button
              onClick={() => {
                setDraftName(name);
                setAskName(true);
              }}
              className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-faint transition hover:text-ink"
            >
              set name
            </button>
          )}

          <span className={`ml-auto text-[11px] font-medium tabular-nums ${text.length > MAX - 200 ? "text-amber-400" : "text-faint"}`}>
            {text.length}/{MAX}
          </span>

          {wait > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-400">
              ⏳ {wait}s
            </span>
          ) : (
            <button
              onClick={() => void handleSend()}
              disabled={!text.trim() || sending || disabled}
              className="btn-primary !rounded-xl !px-3.5 !py-2"
              title="Send (Enter)"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* name chooser */}
      {askName && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setAskName(false)}>
          <div className="card w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-1 text-base font-bold">What should people call you?</h3>
            <p className="mb-4 text-xs text-dim">
              Pick a display name, or stay anonymous. You can change it anytime.
            </p>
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
                  setName("");
                  setAnon(true);
                  setAskName(false);
                }}
                className="btn-ghost"
              >
                Stay Anon
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
