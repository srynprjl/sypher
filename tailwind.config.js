/** @type {import('tailwindcss').Config} */
import tailwindcssAnimate from "tailwindcss-animate";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Ember — a warm sunset burning in a deep plum void. Deliberately far
        // from Discord's cool blurple: amber→rose fire instead of violet→cyan.
        void: "#0e0a11", // deepest layer
        base: "#171118", // page background (warm plum charcoal)
        panel: "#211a26", // panels / chat column
        panel2: "#2d2434", // hover surfaces
        rail: "#0e0a11",
        inputbg: "#1a1320", // inputs
        activec: "#382b42", // active channel
        edge: "#3b2f42", // borders / dividers
        ink: "#f6eef2", // primary text (warm off-white)
        dim: "#b3a3ad", // muted text
        faint: "#7d6a77", // faint text
        accent: "#f97316", // ember orange — primary action
        acc2: "#ea580c", // orange hover
        rosex: "#fb7185", // coral rose — secondary accent
        gold: "#fbbf24", // amber highlight
        online: "#34d399",
        danger: "#f43f5e",
      },
      fontFamily: {
        display: ['"Space Grotesk"', "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        brand: ['"Instrument Serif"', "Georgia", "serif"],
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      borderRadius: {
        xl2: "1.25rem",
      },
      boxShadow: {
        glow: "0 0 24px -6px rgba(249, 115, 22, 0.5)",
        glowSm: "0 0 14px -4px rgba(249, 115, 22, 0.42)",
        card: "0 18px 48px -18px rgba(0, 0, 0, 0.7)",
        input: "0 0 0 2px rgba(249, 115, 22, 0.6)",
      },
      backgroundImage: {
        // warm ember glow + a faint cool counter-glow at the bottom
        emberglow:
          "radial-gradient(55% 50% at 12% 0%, rgba(249,115,22,0.15) 0%, transparent 60%), radial-gradient(48% 44% at 88% 6%, rgba(251,113,133,0.12) 0%, transparent 60%), radial-gradient(72% 58% at 50% 112%, rgba(192,38,211,0.10) 0%, transparent 55%)",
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
