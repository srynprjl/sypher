import { useEffect, useRef, useState } from "react";
import { Gift, Plus, Smile, User, X } from "lucide-react";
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
  const { name, setName, user } = useApp();
  const [text, setText] = useState("");
  // Logged-in users default to sending as their account username; guests use
  // their chosen display name or Anon.
  const [anon, setAnon] = useState(!(user?.username || name));
  const [wait, setWait] = useState(0);
  const [sending, setSending] = useState(false);
  const [askName, setAskName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);
  const anonTouched = useRef(false); // user explicitly chose anon/named via the toggle

  // If a display name appears (e.g. picked in the welcome modal after this
  // input mounted, or the user logs in), stop defaulting to "Anon" unless the
  // user explicitly chose to stay anonymous.
  useEffect(() => {
    if (!anonTouched.current && (user?.username || name).trim()) setAnon(false);
  }, [user, name]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait((w) => (w > 0 ? w - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [wait]);

  const displayName = user?.username || name;
  const effectiveName = anon ? "Anon" : displayName.trim() || "Anon";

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
    <div className="px-4 pb-6">
      {/* compose settings row (Discord keeps this clean; our anon feature lives here) */}
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs">
        <button
          onClick={() => {
            anonTouched.current = true;
            setAnon((a) => !a);
          }}
          className={`inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 font-medium transition-colors ${
            anon ? "bg-panel2 text-[#dbdee1]" : "bg-accent/20 text-accent hover:bg-accent/30"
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
            className="rounded-[4px] px-2 py-1 font-medium text-dim transition-colors hover:text-[#dbdee1]"
          >
            set name
          </button>
        )}
        <span className={`ml-auto tabular-nums text-[11px] text-faint ${text.length > MAX - 200 ? "text-gold" : ""}`}>
          {text.length}/{MAX}
        </span>
        {wait > 0 && (
          <span className="inline-flex items-center gap-1 rounded-[4px] bg-gold/15 px-2 py-0.5 font-semibold text-gold">
            ⏳ {wait}s
          </span>
        )}
      </div>

      {replyTo && (
        <div className="mb-1.5 inline-flex max-w-full items-center gap-2 rounded-[4px] bg-panel2 px-3 py-1.5 text-xs">
          <span className="truncate text-dim">
            Replying to <span className="font-semibold text-accent">{replyTo.display_name}</span>:{" "}
            <span className="line-clamp-1 text-faint">{replyTo.content}</span>
          </span>
          <button onClick={onClearReply} className="shrink-0 rounded p-0.5 text-faint hover:text-[#dbdee1]">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Discord input box */}
      <div
        className={`flex items-end gap-1 rounded-lg bg-inputbg px-4 py-2.5 transition ${
          disabled || wait > 0 ? "opacity-50" : ""
        }`}
      >
        <button
          title="Attach (coming never)"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-[4px] text-[#b5bac1] transition-colors hover:bg-panel2"
        >
          <Plus className="h-6 w-6" />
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
          className="min-h-[36px] flex-1 resize-none bg-transparent px-1 text-[15px] leading-6 text-[#dbdee1] outline-none placeholder:text-faint"
        />
        <button
          title="Gift (also fake)"
          className="hidden h-9 w-9 shrink-0 place-items-center rounded-[4px] text-[#b5bac1] transition-colors hover:bg-panel2 sm:grid"
        >
          <Gift className="h-6 w-6" />
        </button>
        <button
          title="Emoji (also fake)"
          className="hidden h-9 w-9 shrink-0 place-items-center rounded-[4px] text-[#b5bac1] transition-colors hover:bg-panel2 sm:grid"
        >
          <Smile className="h-6 w-6" />
        </button>
      </div>

      {/* name chooser */}
      {askName && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setAskName(false)}>
          <div className="card w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-1 text-base font-semibold">What should people call you?</h3>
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
          </div>
        </div>
      )}
    </div>
  );
}
