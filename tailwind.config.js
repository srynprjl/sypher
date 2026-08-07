/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        base: "#313338", // chat background
        panel: "#2b2d31", // channel sidebar / member list
        panel2: "#35373c", // hover surface
        rail: "#1e1f22", // server rail
        inputbg: "#383a40", // message input
        activec: "#404249", // active channel
        edge: "#26282c", // borders / dividers
        ink: "#dbdee1", // primary text
        dim: "#949ba4", // muted text
        faint: "#6d6f78", // faint text
        accent: "#5865f2", // blurple
        acc2: "#4752c4", // blurple hover
        gold: "#f0b232", // ad / cooldown
        online: "#23a55a",
        danger: "#da373c",
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        input: "0 0 0 1px #5865f2",
      },
    },
  },
  plugins: [],
};
