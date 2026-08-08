import { motion } from "framer-motion";
import { Download, FileText, Pencil, Reply, Trash2 } from "lucide-react";
import type { Attachment, Message } from "../lib/types";
import { discordTime, hashColor, initials } from "../lib/format";
import { formatBytes } from "../lib/media";

// Renders a message attachment: image (click to open full size), audio player,
// video player, or a generic file chip with size + download.
function AttachmentView({ a }: { a: Attachment }) {
  if (a.kind === "image") {
    return (
      <a href={a.url} target="_blank" rel="noreferrer" className="mt-1.5 block max-w-sm">
        <img src={a.url} alt={a.name} loading="lazy" className="max-h-72 w-auto rounded-xl border border-edge/60" />
      </a>
    );
  }
  if (a.kind === "audio") {
    return (
      <div className="mt-1.5 max-w-sm rounded-xl border border-edge/60 bg-void/40 p-2">
        <audio controls src={a.url} className="h-10 w-full" />
        <p className="mt-1 flex items-center gap-1 text-[11px] text-faint">
          {a.name} · {formatBytes(a.size)}
        </p>
      </div>
    );
  }
  if (a.kind === "video") {
    return (
      <video controls src={a.url} className="mt-1.5 max-h-72 rounded-xl border border-edge/60" />
    );
  }
  return (
    <a
      href={a.url}
      target="_blank"
      rel="noreferrer"
      className="mt-1.5 inline-flex max-w-xs items-center gap-2 rounded-xl border border-edge/60 bg-void/40 px-3 py-2 text-sm transition hover:border-accent/50"
    >
      <FileText className="h-5 w-5 shrink-0 text-accent" />
      <span className="min-w-0 truncate text-dim">{a.name}</span>
      <span className="shrink-0 text-[11px] text-faint">{formatBytes(a.size)}</span>
      <Download className="h-4 w-4 shrink-0 text-faint" />
    </a>
  );
}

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

        {m.content && (
          <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.375rem] text-ink/95">
            {m.content}
            {m.edited_at && <span className="ml-1.5 text-[10px] text-faint">(edited)</span>}
          </p>
        )}
        {m.attachment && <AttachmentView a={m.attachment} />}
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
