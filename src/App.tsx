import { useEffect, useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppProvider } from "./lib/store";
import { chatSocket } from "./lib/socket";
import { TooltipProvider } from "./components/ui/tooltip";
import ErrorBoundary from "./components/ErrorBoundary";
import PaymentAd from "./components/PaymentAd";
import ChatPage from "./pages/ChatPage";
import PayPage from "./pages/PayPage";
import AdminPage from "./pages/AdminPage";

// keep the realtime socket alive for the whole session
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

export default function App() {
  const kbInset = useKeyboardInset();
  const fieldFocused = useFieldFocused();

  // Also lift the inset into a CSS var so fixed overlays (dialogs) pad up.
  useEffect(() => {
    document.documentElement.style.setProperty("--kb-inset", `${kbInset}px`);
  }, [kbInset]);

  return (
    <TooltipProvider delayDuration={200}>
      <AppProvider>
        <ErrorBoundary>
        <BrowserRouter>
          <div className="flex h-full flex-col" style={{ paddingBottom: kbInset }}>
            <main className="relative min-h-0 flex-1 pb-12">
              <Routes>
                <Route path="/" element={<ChatPage />} />
                {/* invite link — e.g. https://host/s/42 opens that server */}
                <Route path="/s/:id" element={<ChatPage />} />
                <Route path="/pay" element={<PayPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="*" element={<ChatPage />} />
              </Routes>
            </main>
            {!fieldFocused && kbInset === 0 && <PaymentAd />}
          </div>
        </BrowserRouter>
        </ErrorBoundary>
      </AppProvider>
    </TooltipProvider>
  );
}
