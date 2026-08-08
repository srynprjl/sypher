/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Nocturne — a deep, blue-tinted void with aurora accents.
        void: "#070a11", // deepest layer (rail / page edge)
        base: "#0b0f18", // chat background
        panel: "#111726", // channel sidebar / member list
        panel2: "#1a2336", // hover surface
        rail: "#080c14", // server rail
        inputbg: "#0e1420", // message input
        activec: "#253049", // active channel
        edge: "#1c2440", // borders / dividers
        ink: "#e8ecf5", // primary text
        dim: "#98a3ba", // muted text
        faint: "#59637c", // faint text
        accent: "#8b5cf6", // aurora violet
        acc2: "#7c46e6", // violet hover
        cyanx: "#22d3ee", // aurora cyan
        gold: "#f5c044",
        online: "#34d399",
        danger: "#f43f5e",
      },
      fontFamily: {
        display: ['"Space Grotesk"', "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      borderRadius: {
        xl2: "1.25rem",
      },
      boxShadow: {
        glow: "0 0 24px -6px rgba(139, 92, 246, 0.55)",
        glowSm: "0 0 14px -4px rgba(139, 92, 246, 0.5)",
        card: "0 18px 48px -18px rgba(0, 0, 0, 0.65)",
        input: "0 0 0 2px rgba(139, 92, 246, 0.7)",
      },
      backgroundImage: {
        aurora:
          "radial-gradient(58% 55% at 12% 0%, rgba(139,92,246,0.16) 0%, transparent 60%), radial-gradient(50% 48% at 88% 8%, rgba(34,211,238,0.10) 0%, transparent 60%), radial-gradient(70% 60% at 50% 110%, rgba(139,92,246,0.10) 0%, transparent 55%)",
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
      },
      animation: {
        shimmer: "shimmer 2.4s linear infinite",
        pulseDot: "pulseDot 1.2s ease-in-out infinite",
        float: "float 4s ease-in-out infinite",
        fadeUp: "fadeUp 0.35s ease-out both",
        spinSlow: "spinSlow 9s linear infinite",
      },
    },
  },
  plugins: [],
};
