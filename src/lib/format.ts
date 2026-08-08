export function formatFull(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function discordTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `Today at ${time}`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return `Yesterday at ${time}`;
  const date = d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
  return `${date} at ${time}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Warm avatar gradients — amber/rose/ember tones that fit the theme.
const GRADIENTS: [string, string][] = [
  ["#f97316", "#fbbf24"],
  ["#fb7185", "#f59e0b"],
  ["#f59e0b", "#fb923c"],
  ["#f87171", "#fbbf24"],
  ["#e879f9", "#fb7185"],
  ["#34d399", "#fbbf24"],
  ["#fb7185", "#e879f9"],
  ["#fbbf24", "#fb7185"],
];

// Discord-style solid username color (readable on the dark chat background).
export function hashColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue} 58% 62%)`;
}

export function hashGradient(name: string): [string, string] {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

// Parse a cooldown-seconds input (string or number). Unlike `Number(x) || 5`,
// this treats "0" as 0 — a zero cooldown means "no cooldown". Only truly empty
// or non-numeric input falls back to the default.
export function clampCooldown(v: string | number, dflt = 5): number {
  const s = String(v).trim();
  if (s === "") return dflt;
  const n = Number(s);
  return Number.isFinite(n) ? Math.min(120, Math.max(0, Math.round(n))) : dflt;
}
