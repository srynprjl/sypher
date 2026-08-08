// TanStack Start — client entry point.
//
// Replaces the old src/main.tsx createRoot boot. The server sends SSR HTML
// (rendered by src/ssr.tsx through the router factory in src/router.tsx), and
// StartClient hydrates it — the router instance is resolved internally from
// the plugin's entry wiring. initTheme() runs before hydration so the saved
// theme + fonts are applied before the first interactive paint (the inline
// head script in __root.tsx covers the pre-hydration paint).
import { hydrateRoot } from "react-dom/client";
import { StartClient } from "@tanstack/react-start/client";
import { initTheme } from "./lib/theme";
import "./index.css";

initTheme();

hydrateRoot(document, <StartClient />);
