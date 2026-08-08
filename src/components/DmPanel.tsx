// Direct-message panel — a floating card (like the voice panel) listing your
// conversations, plus a "new message" flow that resolves a username and opens
// (or reopens) that conversation. The parent decides what happens when one is
// picked (it swaps the main chat area to <DmThread>).
import { useState } from "react";
import { Loader2, MessageSquare, Search, Send, X } from "lucide-react";
import type { DmConversation } from "../lib/types";
import { useDmConversationsQuery, useStartDmMutation } from "../lib/hooks";
import { findUserByUsername } from "../lib/api";
import { hashSolid, initials } from "../lib/format";

interface Props {
  onClose: () => void;
  onOpen: (conv: DmConversation) => void;
}

export default function DmPanel({ onClose, onOpen }: Props) {
  const convsQuery = useDmConversationsQuery();
  const conversations = convsQuery.data ?? [];
  const startDm = useStartDmMutation();

  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startNew() {
    const q = query.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    try {
      const found = await findUserByUsername(q);
      if (!found) throw new Error(`No user named "${q}"`);
      const conv = await startDm.mutateAsync(found.id);
      setQuery("");
      onOpen(conv);
    } catch (e) {
      setError((e as Error).message || "Could not start a conversation");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel-glass absolute bottom-16 right-4 z-30 w-80 max-w-[calc(100%-2rem)] overflow-hidden">
      <div className="flex items-center gap-2 border-b border-edge/60 bg-void/40 px-4 py-3">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent text-white">
          <MessageSquare className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">Direct messages</p>
          <p className="text-[11px] text-dim">Only logged-in users · encrypted at rest</p>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* new message */}
      <div className="border-b border-edge/60 px-4 py-2.5">
        <div className="flex items-center gap-1.5 rounded-xl border border-edge/70 bg-inputbg px-2.5 py-1.5">
          <Search className="h-4 w-4 shrink-0 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void startNew()}
            placeholder="Start a message with a username…"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-faint"
          />
          <button
            onClick={() => void startNew()}
            disabled={!query.trim() || busy}
            title="Open conversation"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent text-white transition enabled:hover:brightness-110 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          </button>
        </div>
        {error && <p className="mt-1.5 text-xs font-semibold text-danger">{error}</p>}
      </div>

      {/* conversations */}
      <ul className="max-h-56 overflow-y-auto px-2 py-2">
        {conversations.length === 0 && (
          <li className="px-2 py-4 text-center text-xs text-faint">
            No conversations yet. Type a username above to start one.
          </li>
        )}
        {conversations.map((c) => (
          <li key={c.id}>
            <button
              onClick={() => onOpen(c)}
              className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-panel2"
            >
              <span
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[11px] font-bold text-white"
                style={{ background: hashSolid(c.other.username) }}
              >
                {initials(c.other.username)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-ink">{c.other.username}</span>
                  {(c.other.custom_badge || c.other.role === "admin") && (
                    <span
                      className={`rounded-md border px-1 py-px text-[8px] font-bold uppercase tracking-wider ${
                        c.other.role === "admin" && !c.other.custom_badge
                          ? "border-accent/40 bg-accent/15 text-accent"
                          : "border-accent/40 bg-accent/15 text-accent"
                      }`}
                    >
                      {c.other.custom_badge || "ADMIN"}
                    </span>
                  )}
                </span>
                <span className="block truncate text-xs text-dim">
                  {c.last_message ? (c.last_message.mine ? "You: " : "") + c.last_message.content : "No messages yet"}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
