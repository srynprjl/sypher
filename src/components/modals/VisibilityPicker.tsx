// Shared visibility radio group for the create/manage server modals.
import { Check, Globe, Link2, Radio } from "lucide-react";
import type { ServerVisibility } from "../../lib/types";

export const VIS_OPTIONS: {
  id: ServerVisibility;
  icon: typeof Globe;
  label: string;
  hint: string;
  adminOnly?: boolean;
}[] = [
  { id: "link", icon: Link2, label: "Link only", hint: "Only people with the invite link can find it" },
  { id: "public", icon: Globe, label: "Public", hint: "Listed in the directory — anyone can join" },
  { id: "all", icon: Radio, label: "Broadcast", hint: "Shown in every visitor's sidebar (admins only)", adminOnly: true },
];

interface Props {
  value: ServerVisibility;
  onChange: (v: ServerVisibility) => void;
  isAdmin: boolean;
}

export default function VisibilityPicker({ value, onChange, isAdmin }: Props) {
  return (
    <div className="space-y-1.5">
      <span className="label">Who can find it?</span>
      <div className="flex flex-col gap-2">
        {VIS_OPTIONS.filter((o) => !o.adminOnly || isAdmin).map((o) => {
          const Icon = o.icon;
          const active = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => onChange(o.id)}
              className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                active
                  ? "border-accent/70 bg-accent/15 text-ink shadow-glowSm"
                  : "border-edge text-dim hover:bg-panel2"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : "text-faint"}`} />
              <span>
                {o.label}
                <span className="block font-normal text-faint">{o.hint}</span>
              </span>
              {active && <Check className="ml-auto h-4 w-4 text-accent" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
