import { Crown } from "lucide-react";
import { hashGradient, initials } from "../lib/format";

interface Props {
  names: string[];
  count: number;
}

export default function MemberList({ names, count }: Props) {
  return (
    <aside className="hidden w-56 shrink-0 flex-col border-l border-edge/60 bg-panel/70 lg:flex">
      <div className="border-b border-edge/60 p-4">
        <h3 className="text-[11px] font-bold uppercase tracking-widest text-faint">Members</h3>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-dim">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
          {count} online
        </p>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {names.length === 0 && <p className="px-2 py-2 text-xs text-faint">No one here yet…</p>}
        {names.map((n) => {
          const [g1, g2] = hashGradient(n);
          return (
            <div key={n} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-white/5">
              <span
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[10px] font-extrabold text-base"
                style={{ background: `linear-gradient(135deg, ${g1}, ${g2})` }}
              >
                {initials(n)}
              </span>
              <span className="truncate text-[13px] font-medium text-ink/85">{n}</span>
              {n === "Anon" && <Crown className="ml-auto h-3.5 w-3.5 text-gold/70" />}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
