// Settings — theme + typography.
// Every choice is applied live (CSS variables + data-theme + Google Fonts
// <link>) and persisted to localStorage via lib/theme.ts, so it survives
// reloads and applies before first paint on the next visit.
import { useState } from "react";
import { Check, Palette, Type } from "lucide-react";
import { BODY_FONTS, DISPLAY_FONTS, THEMES, applyFontPrefs, applyTheme, readPrefs, savePrefs, type ThemePrefs } from "../lib/theme";

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<ThemePrefs>(readPrefs());

  const apply = (next: ThemePrefs) => {
    setPrefs(next);
    savePrefs(next);
    applyTheme(next.theme);
    applyFontPrefs(next.bodyFont, next.displayFont);
  };

  return (
    <div className="mx-auto max-w-2xl p-4 sm:p-6">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-ink">Settings</h1>
        <p className="mt-1 text-sm text-dim">
          Pick a theme and typography — saved to this device, applied instantly.
        </p>
      </header>

      {/* ── theme picker ── */}
      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-dim">
          <Palette className="h-4 w-4" /> Theme
        </h2>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {THEMES.map((t) => {
            const active = prefs.theme === t.id;
            return (
              <button
                key={t.id}
                onClick={() => apply({ ...prefs, theme: t.id })}
                className={`relative rounded-2xl border p-3 text-left transition ${
                  active ? "border-accent bg-accent/10" : "border-edge/70 bg-void/30 hover:border-edge"
                }`}
              >
                <span className="flex gap-1.5">
                  {t.swatch.map((c) => (
                    <span key={c} className="h-5 w-5 rounded-full border border-black/20" style={{ background: c }} />
                  ))}
                </span>
                <span className="mt-2 block text-sm font-semibold text-ink">{t.name}</span>
                <span className="mt-0.5 block text-[11px] leading-4 text-dim">{t.blurb}</span>
                {active && (
                  <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-accent text-white">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-faint">
          AMOLED uses pure black — best on OLED phones. Paper is a light theme for daylight.
        </p>
      </section>

      {/* ── fonts ── */}
      <section className="card mt-4 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-dim">
          <Type className="h-4 w-4" /> Typography
        </h2>
        <div className="mt-4 space-y-4">
          <div>
            <p className="mb-2 text-xs font-semibold text-dim">Body font</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {BODY_FONTS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => apply({ ...prefs, bodyFont: f.id })}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    prefs.bodyFont === f.id ? "border-accent bg-accent/10" : "border-edge/70 bg-void/30 hover:border-edge"
                  }`}
                >
                  <span className="block text-sm font-semibold text-ink" style={{ fontFamily: `"${f.id}", sans-serif` }}>
                    {f.sample}
                  </span>
                  <span className="text-[10px] text-faint">{f.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-dim">Display font (headings)</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {DISPLAY_FONTS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => apply({ ...prefs, displayFont: f.id })}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    prefs.displayFont === f.id ? "border-accent bg-accent/10" : "border-edge/70 bg-void/30 hover:border-edge"
                  }`}
                >
                  <span className="block text-lg font-bold text-ink" style={{ fontFamily: `"${f.id}", sans-serif` }}>
                    {f.sample}
                  </span>
                  <span className="text-[10px] text-faint">{f.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── live preview ── */}
      <section className="card mt-4 p-5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-dim">Preview</h2>
        <div className="mt-3 rounded-2xl border border-edge/60 bg-void/40 p-4">
          <p className="font-display text-lg font-bold text-ink">Sypher — anonymous rooms</p>
          <p className="mt-1 text-sm text-dim">
            A message from <span className="font-semibold text-accent">Anon</span> in #general · this is how your theme
            and fonts look.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-primary !py-1.5 text-xs">Primary</button>
            <button className="btn-ghost !py-1.5 text-xs">Ghost</button>
            <span className="pill">pill</span>
          </div>
        </div>
      </section>
    </div>
  );
}
