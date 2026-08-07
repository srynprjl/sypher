import { motion } from "framer-motion";
import { Pencil, Reply, Trash2 } from "lucide-react";
import type { Message } from "../lib/types";
import { formatTime, hashGradient, initials, timeAgo } from "../lib/format";

interface Props {
  message: Message;
  isGroupStart: boolean;
  isAdmin: boolean;
  editing: boolean;
  editText: string;
  onEditText: (v: string) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
}

export default function MessageItem({
  message: m,
  isGroupStart,
  isAdmin,
  editing,
  editText,
  onEditText,
  onSaveEdit,
  onCancelEdit,
  onReply,
  onEdit,
  onDelete,
}: Props) {
  const [g1, g2] = hashGradient(m.display_name);
  const canEdit = m.mine || isAdmin;
  const canDelete = m.mine || isAdmin;

  if (editing) {
    return (
      <div className="mx-4 my-1 rounded-xl border border-accent/30 bg-accent/5 p-3">
        <textarea
          value={editText}
          onChange={(e) => onEditText(e.target.value)}
          rows={2}
          maxLength={4000}
          autoFocus
          className="w-full resize-none rounded-lg bg-base/70 p-2.5 text-sm outline-none ring-1 ring-edge focus:ring-accent/40"
        />
        <div className="mt-2 flex items-center gap-2">
          <button onClick={onSaveEdit} className="btn-primary !px-3 !py-1.5 text-xs">
            Save
          </button>
          <button onClick={onCancelEdit} className="btn-ghost !px-3 !py-1.5 text-xs">
            Cancel
          </button>
          <span className="ml-auto text-[11px] text-faint">{editText.length}/4000</span>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={`group relative flex gap-3 px-4 py-0.5 hover:bg-white/[0.03] ${isGroupStart ? "mt-3" : ""}`}
    >
      {isGroupStart ? (
        <span
          className="mt-0.5 grid h-10 w-10 shrink-0 select-none place-items-center rounded-full text-xs font-extrabold text-base ring-2 ring-panel"
          style={{ background: `linear-gradient(135deg, ${g1}, ${g2})` }}
        >
          {initials(m.display_name)}
        </span>
      ) : (
        <span className="w-10 shrink-0" />
      )}

      <div className="min-w-0 flex-1">
        {isGroupStart && (
          <div className="flex items-baseline gap-2">
            <span
              className={`text-[13px] font-bold ${m.is_anon ? "italic text-dim" : ""}`}
              style={{ color: m.is_anon ? undefined : g1 }}
            >
              {m.display_name}
            </span>
            <span className="text-[10px] text-faint" title={new Date(m.created_at).toLocaleString()}>
              {timeAgo(m.created_at)}
            </span>
            {m.is_anon && (
              <span className="rounded bg-white/5 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wider text-faint">
                anon
              </span>
            )}
          </div>
        )}

        {m.reply && (
          <div className="mt-0.5 max-w-sm cursor-pointer rounded-md border-l-2 border-accent/50 bg-white/[0.04] px-2.5 py-1.5 text-xs text-dim">
            <span className="font-semibold text-accent">↩ {m.reply.display_name}</span>{" "}
            <span className="line-clamp-1">{m.reply.content}</span>
          </div>
        )}
        {m.reply_to && !m.reply && (
          <div className="mt-0.5 max-w-sm rounded-md border-l-2 border-edge bg-white/[0.03] px-2.5 py-1.5 text-xs italic text-faint">
            ↩ reply to a deleted message
          </div>
        )}

        <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-ink/90">
          {m.content}
          {m.edited_at && <span className="ml-1.5 text-[10px] italic text-faint">(edited {formatTime(m.edited_at)})</span>}
        </p>
      </div>

      <div className="absolute -top-2.5 right-3 flex items-center gap-0.5 rounded-lg border border-edge bg-panel2 p-0.5 opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
        <button
          title="Reply"
          onClick={() => onReply(m)}
          className="rounded-md p-1.5 text-dim transition hover:bg-white/10 hover:text-ink"
        >
          <Reply className="h-3.5 w-3.5" />
        </button>
        {canEdit && (
          <button
            title="Edit"
            onClick={() => onEdit(m)}
            className="rounded-md p-1.5 text-dim transition hover:bg-white/10 hover:text-ink"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
        {canDelete && (
          <button
            title={m.mine ? "Delete" : "Delete (admin)"}
            onClick={() => onDelete(m)}
            className="rounded-md p-1.5 text-dim transition hover:bg-red-500/20 hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </motion.div>
  );
}
