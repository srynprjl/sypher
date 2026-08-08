import { motion } from "framer-motion";
import { Pencil, Reply, Trash2 } from "lucide-react";
import type { Message } from "../lib/types";
import { discordTime, hashColor, initials } from "../lib/format";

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
  const nameColor = hashColor(m.display_name);
  const canEdit = m.mine || isAdmin;
  const canDelete = m.mine || isAdmin;

  if (editing) {
    return (
      <div className="mx-4 my-1 rounded-2xl border border-edge/70 bg-panel p-3">
        <textarea
          value={editText}
          onChange={(e) => onEditText(e.target.value)}
          rows={2}
          maxLength={4000}
          autoFocus
          className="w-full resize-none rounded-xl bg-inputbg p-2.5 text-sm text-ink outline-none focus:shadow-input"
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
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.12 }}
      className={`group relative flex gap-3.5 px-4 py-0.5 hover:bg-white/[0.025] ${isGroupStart ? "mt-[17px]" : ""}`}
    >
      {isGroupStart ? (
        <span
          className="mt-0.5 grid h-10 w-10 shrink-0 select-none place-items-center rounded-2xl text-[14px] font-bold text-white shadow-lg"
          style={{ background: `linear-gradient(135deg, ${nameColor}, #2d2434)` }}
        >
          {initials(m.display_name)}
        </span>
      ) : (
        <span className="w-10 shrink-0" />
      )}

      <div className="min-w-0 flex-1">
        {isGroupStart && (
          <div className="flex items-baseline gap-1.5">
            <span
              className={`text-[15px] font-medium leading-5 ${m.is_anon ? "italic opacity-80" : ""}`}
              style={{ color: nameColor }}
            >
              {m.display_name}
            </span>
            <span className="text-[11px] text-faint">{discordTime(m.created_at)}</span>
            {m.is_anon && (
              <span className="rounded-md border border-edge bg-void/50 px-1 text-[9px] font-bold uppercase tracking-wider text-dim">
                anon
              </span>
            )}
          </div>
        )}

        {m.reply && (
          <div className="mt-0.5 flex items-center gap-1.5 border-l-2 border-accent/50 pl-2 text-[13px] leading-5">
            <span
              className="grid h-4 w-4 shrink-0 place-items-center rounded-md text-[7px] font-bold text-white"
              style={{ background: `linear-gradient(135deg, ${hashColor(m.reply.display_name)}, hsl(0 0% 45%))` }}
            >
              {initials(m.reply.display_name).slice(0, 1)}
            </span>
            <span className="font-medium" style={{ color: hashColor(m.reply.display_name) }}>
              {m.reply.display_name}
            </span>
            <span className="min-w-0 truncate text-dim"> {m.reply.content}</span>
          </div>
        )}
        {m.reply_to && !m.reply && (
          <div className="mt-0.5 flex items-center gap-1.5 pl-2 text-[13px] italic leading-5 text-faint">
            ↩ reply to a deleted message
          </div>
        )}

        <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.375rem] text-ink/95">
          {m.content}
          {m.edited_at && <span className="ml-1.5 text-[10px] text-faint">(edited)</span>}
        </p>
      </div>

      {/* hover action bar */}
      <div className="absolute -top-4 right-4 z-10 flex items-center rounded-xl border border-edge bg-void/90 shadow-lg backdrop-blur-sm opacity-0 transition-opacity group-hover:opacity-100">
        <button
          title="Reply"
          onClick={() => onReply(m)}
          className="rounded-xl p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink"
        >
          <Reply className="h-4 w-4" />
        </button>
        {canEdit && (
          <button
            title="Edit"
            onClick={() => onEdit(m)}
            className="rounded-xl p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}
        {canDelete && (
          <button
            title={m.mine ? "Delete" : "Delete (admin)"}
            onClick={() => onDelete(m)}
            className="rounded-xl p-1.5 text-dim transition-colors hover:bg-danger hover:text-white"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </motion.div>
  );
}
