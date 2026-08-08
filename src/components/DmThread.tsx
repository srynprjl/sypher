// Direct-message thread — rendered in the main chat panel when a DM is open.
// Text-only for now (attachments/voice notes are channel features); the same
// at-rest encryption and badge system applies. Realtime: the ws `dm:new`
// handler in ChatPage appends into the query cache (appendDmToCache), so this
// list stays live exactly like a channel.
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, Send, ShieldCheck, User } from "lucide-react";
import type { DmConversation, DmMessage, Message } from "../lib/types";
import { useApp } from "../lib/store";
import { useDmMessagesQuery, useSendDmMutation, appendDmToCache } from "../lib/hooks";
import { hashSolid, initials } from "../lib/format";
import MessageItem from "./MessageItem";

interface Props {
  conversation: DmConversation;
  onBack: () => void;
}

// DMs share the MessageItem renderer; map the slimmer DM shape onto it.
function asMessage(dm: DmMessage): Message {
  return {
    id: dm.id,
    channel_id: dm.conversation_id,
    sender_id: dm.sender_id,
    display_name: dm.display_name,
    is_anon: false,
    content: dm.content,
    attachment: null,
    reply_to: null,
    reply: null,
    created_at: dm.created_at,
    edited_at: null,
    mine: dm.mine,
    badge: dm.badge,
  };
}

export default function DmThread({ conversation, onBack }: Props) {
  const { user } = useApp();
  const other = conversation.other;
  const otherBadge = other.custom_badge || (other.role === "admin" ? "ADMIN" : "USER");
  const messagesQuery = useDmMessagesQuery(conversation.id);
  const messages = messagesQuery.data?.messages ?? [];
  const sendMutation = useSendDmMutation();

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function handleSend() {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    setError(null);
    try {
      const msg = await sendMutation.mutateAsync({ conversationId: conversation.id, content });
      appendDmToCache(conversation.id, msg); // ws echo may beat us — helper dedupes
      setText("");
    } catch (e) {
      setError((e as Error).message || "Could not send");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* DM header */}
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-edge/60 bg-void/30 px-2">
        <button
          onClick={onBack}
          title="Back to channels"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-dim transition-colors hover:bg-panel2 hover:text-ink"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <span
          className="grid h-7 w-7 shrink-0 select-none place-items-center rounded-xl text-[10px] font-bold text-white"
          style={{ background: hashSolid(other.username) }}
        >
          {initials(other.username)}
        </span>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-ink">{other.username}</span>
          <span
            className={`rounded-md border px-1 py-px text-[8px] font-bold uppercase tracking-wider ${
              otherBadge === "ADMIN"
                ? "border-accent/40 bg-accent/15 text-accent"
                : "border-edge bg-panel2/60 text-dim"
            }`}
          >
            {otherBadge}
          </span>
        </div>
        <span className="ml-auto flex items-center gap-1 pr-1 text-[11px] text-faint">
          <ShieldCheck className="h-3.5 w-3.5 text-online" /> Direct message · encrypted at rest
        </span>
      </div>

      {/* messages */}
      <div ref={scrollRef} onScroll={(e) => { const el = e.currentTarget; stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140; }} className="flex-1 overflow-y-auto py-1">
        {!messages.length && (
          <div className="px-4 py-8 text-sm text-faint">
            <p className="font-display text-base font-semibold text-ink">{other.username}</p>
            <p className="mt-1">
              This is the start of your direct conversation with <span className="font-semibold text-ink">{other.username}</span>.
              Say hi — messages are encrypted.
            </p>
          </div>
        )}
        {messages.map((dm, i) => {
          const prev = messages[i - 1];
          const isGroupStart = !prev || prev.sender_id !== dm.sender_id;
          return <MessageItem key={dm.id} message={asMessage(dm)} isGroupStart={isGroupStart} isAdmin={user?.role === "admin"} editing={false} editText="" onEditText={() => {}} onSaveEdit={() => {}} onCancelEdit={() => {}} onReply={() => {}} onEdit={() => {}} onDelete={() => {}} />;
        })}
      </div>

      {/* composer */}
      <div className="shrink-0 px-3 pb-3 pt-1">
        {error && <p className="mb-1.5 rounded-lg bg-danger/15 px-2 py-0.5 text-xs font-semibold text-danger">{error}</p>}
        <div className="relative flex items-end gap-1 rounded-2xl border border-edge/70 bg-inputbg px-3 py-1.5 transition focus-within:border-accent/60 focus-within:shadow-input">
          <textarea
            value={text}
            rows={Math.min(4, Math.max(1, Math.ceil(text.length / 80)))}
            maxLength={4000}
            placeholder={`Message @${other.username}`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            className="min-h-[32px] flex-1 resize-none bg-transparent px-1 text-sm leading-5 text-ink outline-none placeholder:text-faint"
          />
          <button
            title="Send message"
            onClick={() => void handleSend()}
            disabled={!text.trim() || sending}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent text-white transition enabled:hover:brightness-110 disabled:opacity-40 sm:hidden"
          >
            <Send className="h-4 w-4" />
          </button>
          {sending && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-faint" />}
          <User className="h-4 w-4 shrink-0 text-faint" />
        </div>
      </div>
    </div>
  );
}
