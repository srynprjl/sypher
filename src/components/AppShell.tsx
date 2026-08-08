// App shell — the root layout rendered by the TanStack Router root route.
// Owns the provider tree (Tooltip + App context), the error boundary, the
// keyboard-inset behavior for mobile (composer stays above the on-screen
// keyboard), and the bottom promo bar. Pages render via <Outlet />.
import { useEffect, useState } from "react";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { AppProvider } from "../lib/store";
import { chatSocket } from "../lib/socket";
import { TooltipProvider } from "./ui/tooltip";
import ErrorBoundary from "./ErrorBoundary";
import PaymentAd from "./PaymentAd";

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

// True while any input/textarea has focus — used to tuck the promo bar away
// while someone is typing on a small screen.
function useFieldFocused(): boolean {
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      setFocused(Boolean(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)));
    };
    const onFocusOut = () => setFocused(false);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  return focused;
}

export default function AppShell() {
  const kbInset = useKeyboardInset();
  const fieldFocused = useFieldFocused();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Lift the inset into a CSS var so fixed overlays (dialogs) pad up too.
  useEffect(() => {
    document.documentElement.style.setProperty("--kb-inset", `${kbInset}px`);
  }, [kbInset]);

  return (
    <TooltipProvider delayDuration={200}>
      <AppProvider>
        <ErrorBoundary>
          <div className="flex h-full flex-col" style={{ paddingBottom: kbInset }}>
            {/* pb-12 only while the promo bar is actually shown — while typing
                (keyboard up) the bar hides, so the freed 48px goes to messages. */}
            <main className={`relative min-h-0 flex-1 ${!fieldFocused && kbInset === 0 ? "pb-12" : ""}`}>
              <Outlet />
            </main>
            {pathname !== "/pay" && !fieldFocused && kbInset === 0 && <PaymentAd />}
          </div>
        </ErrorBoundary>
      </AppProvider>
    </TooltipProvider>
  );
}
