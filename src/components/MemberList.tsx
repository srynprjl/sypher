import { hashColor, initials } from "../lib/format";

interface Props {
  names: string[];
  count: number;
}

export default function MemberList({ names, count }: Props) {
  return (
    <aside className="hidden w-60 shrink-0 flex-col bg-panel lg:flex">
      <div className="px-2 pt-6">
        <h3 className="px-2 text-xs font-bold uppercase text-dim">Members — {count}</h3>
      </div>
      <div className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
        {names.length === 0 && <p className="px-2 py-2 text-xs text-faint">No one here yet…</p>}
        {names.map((n) => (
          <div
            key={n}
            className="flex items-center gap-3 rounded-[4px] px-2 py-1 transition-colors hover:bg-panel2"
          >
            <span className="relative shrink-0">
              <span
                className="grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold text-white"
                style={{ background: `linear-gradient(135deg, ${hashColor(n)}, hsl(0 0% 45%))` }}
              >
                {initials(n)}
              </span>
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-[3px] border-panel bg-online" />
            </span>
            <span className="truncate text-[15px] font-medium text-dim transition-colors hover:text-[#dbdee1]">
              {n}
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}
