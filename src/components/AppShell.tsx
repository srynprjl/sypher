// App shell — the root layout rendered by the TanStack Router root route.
// Owns the provider tree (Tooltip + App context), the error boundary and the
// keyboard-inset behavior for mobile (composer stays above the on-screen
// keyboard). Pages render via <Outlet />.
import { useEffect, useState } from "react";
import { Outlet } from "@tanstack/react-router";
import { AppProvider } from "../lib/store";
import { chatSocket } from "../lib/socket";
import { TooltipProvider } from "./ui/tooltip";
import ErrorBoundary from "./ErrorBoundary";

// Keep the realtime socket alive for the whole session (module scope, guarded
// against re-entry).
chatSocket.connect();

// How many px of the layout viewport the on-screen keyboard covers. Some
// browsers (iOS Safari, older Android) keep the layout viewport the same size
// when the keyboard opens, so a 100%-height app shell gets hidden underneath
// it. The visual viewport shrinks, though — we pad the shell by that amount so
// the composer stays visible. Browsers with interactive-widget=resizes-content
// shrink window.innerHeight themselves, making this diff ~0 (no double padding).
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const measure = () => {
      const diff = window.innerHeight - vv.height;
      setInset(diff > 100 ? diff : 0); // ignore small address-bar-only changes
    };
    measure();
    vv.addEventListener("resize", measure);
    vv.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      vv.removeEventListener("resize", measure);
      vv.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);
  return inset;
}

export default function AppShell() {
  const kbInset = useKeyboardInset();

  // Lift the inset into a CSS var so fixed overlays (dialogs) pad up too.
  useEffect(() => {
    document.documentElement.style.setProperty("--kb-inset", `${kbInset}px`);
  }, [kbInset]);

  return (
    <TooltipProvider delayDuration={200}>
      <AppProvider>
        <ErrorBoundary>
          <div className="flex h-full flex-col" style={{ paddingBottom: kbInset }}>
            <main className="relative min-h-0 flex-1">
              <Outlet />
            </main>
          </div>
        </ErrorBoundary>
      </AppProvider>
    </TooltipProvider>
  );
}
