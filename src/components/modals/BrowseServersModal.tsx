// Public directory modal — pure presentational: the parent loads the list and
// decides what happens when a room is opened.
import type { ServerInfo } from "../../lib/types";
import Modal from "../Modal";

interface Props {
  open: boolean;
  onClose: () => void;
  servers: ServerInfo[];
  isJoined: (id: string) => boolean;
  onOpen: (s: ServerInfo) => void;
}

export default function BrowseServersModal({ open, onClose, servers, isJoined, onOpen }: Props) {
  return (
    <Modal open={open} onClose={onClose} title="Public rooms" subtitle="Anyone can join these — no account needed.">
      <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
        {servers.length === 0 && (
          <p className="py-6 text-center text-sm text-faint">
            No public rooms yet. Be the first — create one and flip it to public!
          </p>
        )}
        {servers.map((s) => {
          const joined = isJoined(s.id);
          return (
            <div
              key={s.id}
              className="flex items-center gap-3 rounded-2xl border border-edge/60 bg-inputbg p-3 transition-colors hover:border-accent/40"
            >
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white"
                style={{ background: `linear-gradient(135deg, ${s.icon_color}, #fb7185)` }}
              >
                {s.name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{s.name}</p>
                <p className="truncate text-xs text-dim">
                  {s.description || `${s.channel_count} channel${s.channel_count === 1 ? "" : "s"}`}
                </p>
              </div>
              <button className={joined ? "btn-ghost text-xs" : "btn-primary text-xs"} onClick={() => onOpen(s)}>
                {joined ? "Open" : "Join"}
              </button>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
