/** @type {import('tailwindcss').Config} */
import tailwindcssAnimate from "tailwindcss-animate";

// Sypher design system — every color is a CSS variable (--s-*) swapped by the
// active theme in src/index.css. No hardcoded hex in components, no gradients:
// flat fills + hairline borders + one accent. Fonts are CSS vars too, set from
// the Google Fonts picker (src/lib/theme.ts).
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        void: "rgb(var(--s-void) / <alpha-value>)", // deepest layer
        base: "rgb(var(--s-bg) / <alpha-value>)", // page background
        panel: "rgb(var(--s-surface) / <alpha-value>)", // panels / chat column
        panel2: "rgb(var(--s-surface2) / <alpha-value>)", // hover surfaces
        rail: "rgb(var(--s-void) / <alpha-value>)",
        inputbg: "rgb(var(--s-surface3) / <alpha-value>)", // inputs
        activec: "rgb(var(--s-surface4) / <alpha-value>)", // active channel
        edge: "rgb(var(--s-border) / <alpha-value>)", // borders / dividers
        ink: "rgb(var(--s-text) / <alpha-value>)", // primary text
        dim: "rgb(var(--s-muted) / <alpha-value>)", // muted text
        faint: "rgb(var(--s-faint) / <alpha-value>)", // faint text
        accent: "rgb(var(--s-accent) / <alpha-value>)", // primary action
        acc2: "rgb(var(--s-accent2) / <alpha-value>)", // accent hover
        rosex: "rgb(var(--s-accent2) / <alpha-value>)", // legacy alias
        gold: "rgb(var(--s-warn) / <alpha-value>)", // warning highlight
        online: "rgb(var(--s-online) / <alpha-value>)",
        danger: "rgb(var(--s-danger) / <alpha-value>)",
      },
      fontFamily: {
        display: ["var(--s-font-display)"],
        brand: ["var(--s-font-display)"],
        sans: ["var(--s-font-body)"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      borderRadius: {
        xl2: "1.25rem",
      },
      boxShadow: {
        glow: "0 0 22px -8px rgb(var(--s-accent) / 0.45)",
        glowSm: "0 0 12px -6px rgb(var(--s-accent) / 0.4)",
        card: "0 18px 48px -18px rgba(0, 0, 0, 0.7)",
        input: "0 0 0 2px rgb(var(--s-accent) / 0.55)",
      },
      keyframes: {
        shimmer: {
          "0%": { transform: "translateX(-120%)" },
          "100%": { transform: "translateX(420%)" },
        },
        pulseDot: {
          "0%, 100%": { opacity: 0.25, transform: "translateY(0)" },
          "50%": { opacity: 1, transform: "translateY(-3px)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-6px)" },
        },
        fadeUp: {
          "0%": { opacity: 0, transform: "translateY(10px)" },
          "100%": { opacity: 1, transform: "translateY(0)" },
        },
        spinSlow: {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" },
        },
        emberPulse: {
          "0%, 100%": { opacity: 0.55 },
          "50%": { opacity: 1 },
        },
      },
      animation: {
        shimmer: "shimmer 2.4s linear infinite",
        pulseDot: "pulseDot 1.2s ease-in-out infinite",
        float: "float 4s ease-in-out infinite",
        fadeUp: "fadeUp 0.35s ease-out both",
        spinSlow: "spinSlow 9s linear infinite",
        emberPulse: "emberPulse 2.2s ease-in-out infinite",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};
