// Sypher theme system.
//
// Everything is driven by CSS variables on <html> (see index.css): each theme
// (data-theme attribute) swaps the palette, and fonts are injected as Google
// Fonts <link> tags + CSS vars. Preferences persist in localStorage and are
// applied before first paint (initTheme is called at the top of main.tsx).
//
// Design language: flat, no gradients. Surfaces are solid fills separated by
// hairline borders; accents are solid chips. Light uses space + contrast, not
// glow, to stay readable in AMOLED mode (pure #000) as well as light themes.

export interface ThemeDef {
  id: string;
  name: string;
  blurb: string;
  dark: boolean;
  swatch: [string, string, string]; // [bg, surface, accent]
}

export const THEMES: ThemeDef[] = [
  { id: "ember", name: "Ember", blurb: "Warm plum + ember orange", dark: true, swatch: ["#161117", "#211a26", "#f97316"] },
  { id: "ocean", name: "Ocean", blurb: "Deep navy + electric cyan", dark: true, swatch: ["#0d131f", "#131c2e", "#22d3ee"] },
  { id: "mint", name: "Mint", blurb: "Dark forest + fresh mint", dark: true, swatch: ["#0c1612", "#12211a", "#34d399"] },
  { id: "sakura", name: "Sakura", blurb: "Charcoal + blush pink", dark: true, swatch: ["#180f14", "#241722", "#fb7185"] },
  { id: "amoled", name: "AMOLED", blurb: "Pure black — saves battery", dark: true, swatch: ["#000000", "#0a0a0c", "#a78bfa"] },
  { id: "paper", name: "Paper", blurb: "Light, high-contrast", dark: false, swatch: ["#f6f3ef", "#ffffff", "#c2410c"] },
];

export interface FontDef {
  id: string;
  label: string;
  css: string; // Google Fonts css2 family value
  sample: string;
}

// Curated Google Fonts. css is the full family spec for the css2 URL, and is
// also reused as the CSS var value so tailwind's font-display/font-sans resolve.
export const BODY_FONTS: FontDef[] = [
  { id: "Inter", label: "Inter", css: "Inter:wght@400;500;600;700;800", sample: "The quick brown fox" },
  { id: "Manrope", label: "Manrope", css: "Manrope:wght@400;500;600;700;800", sample: "The quick brown fox" },
  { id: "Outfit", label: "Outfit", css: "Outfit:wght@300;400;500;600;700", sample: "The quick brown fox" },
  { id: "DM Sans", label: "DM Sans", css: "DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700", sample: "The quick brown fox" },
  { id: "Rubik", label: "Rubik", css: "Rubik:wght@400;500;600;700", sample: "The quick brown fox" },
  { id: "Nunito Sans", label: "Nunito Sans", css: "Nunito+Sans:opsz,wght@6..12,400;6..12,600;6..12,800", sample: "The quick brown fox" },
  { id: "IBM Plex Sans", label: "IBM Plex Sans", css: "IBM+Plex+Sans:wght@400;500;600;700", sample: "The quick brown fox" },
  { id: "Work Sans", label: "Work Sans", css: "Work+Sans:wght@400;500;600;700", sample: "The quick brown fox" },
];

export const DISPLAY_FONTS: FontDef[] = [
  { id: "Space Grotesk", label: "Space Grotesk", css: "Space+Grotesk:wght@400;500;600;700", sample: "Sypher" },
  { id: "Sora", label: "Sora", css: "Sora:wght@400;500;600;700;800", sample: "Sypher" },
  { id: "Outfit", label: "Outfit", css: "Outfit:wght@400;500;600;700", sample: "Sypher" },
  { id: "Poppins", label: "Poppins", css: "Poppins:wght@400;500;600;700;800", sample: "Sypher" },
  { id: "Fraunces", label: "Fraunces", css: "Fraunces:opsz,wght@9..144,500;9..144,700", sample: "Sypher" },
  { id: "Playfair Display", label: "Playfair Display", css: "Playfair+Display:wght@500;600;700", sample: "Sypher" },
  { id: "Bebas Neue", label: "Bebas Neue", css: "Bebas+Neue", sample: "SYPHER" },
  { id: "JetBrains Mono", label: "JetBrains Mono", css: "JetBrains+Mono:wght@400;600;700", sample: "Sypher" },
];

const PREF_KEY = "sypher_prefs";

export interface ThemePrefs {
  theme: string;
  bodyFont: string;
  displayFont: string;
}

// Exported so the settings page can start from the same defaults server-side
// (hydration-safe: the SSR HTML and the first client render must match).
export const DEFAULTS: ThemePrefs = { theme: "ember", bodyFont: "Inter", displayFont: "Space Grotesk" };

export function readPrefs(): ThemePrefs {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    const p = raw ? JSON.parse(raw) : {};
    return {
      theme: typeof p.theme === "string" ? p.theme : DEFAULTS.theme,
      bodyFont: typeof p.bodyFont === "string" ? p.bodyFont : DEFAULTS.bodyFont,
      displayFont: typeof p.displayFont === "string" ? p.displayFont : DEFAULTS.displayFont,
    };
  } catch {
    return DEFAULTS;
  }
}

export function savePrefs(p: ThemePrefs) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

const loadedFonts = new Set<string>();

// Inject a Google Fonts stylesheet once per family.
function loadFont(font: FontDef) {
  const href = `https://fonts.googleapis.com/css2?family=${font.css}&display=swap`;
  if (loadedFonts.has(href)) return;
  loadedFonts.add(href);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

// Load the Google Fonts stylesheets and point the CSS vars at them. Exported so
// the settings page can re-apply on change without reloading the app.
export function applyFontPrefs(bodyId: string, displayId: string) {
  const body = BODY_FONTS.find((f) => f.id === bodyId);
  const display = DISPLAY_FONTS.find((f) => f.id === displayId);
  if (body) loadFont(body);
  if (display) loadFont(display);
  const root = document.documentElement;
  root.style.setProperty("--s-font-body", `"${bodyId}", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`);
  root.style.setProperty("--s-font-display", `"${displayId}", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`);
}

export function applyTheme(themeId: string) {
  document.documentElement.dataset.theme = themeId;
}

export function initTheme() {
  const p = readPrefs();
  applyTheme(p.theme);
  applyFontPrefs(p.bodyFont, p.displayFont);
}
