// Bottom promo bar — flat Sypher+ upsell. Links to the checkout (/pay).
// Hidden while typing or when the on-screen keyboard is up (see AppShell).
import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";

export default function PaymentAd() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 h-11 border-t border-edge/60 bg-panel/90 backdrop-blur-xl sm:h-12">
      <div className="relative flex h-full items-center justify-center gap-2 px-3 sm:gap-3 sm:px-4">
        <Sparkles className="hidden h-4 w-4 shrink-0 text-accent sm:block" />
        <p className="truncate text-xs font-semibold tracking-tight text-dim sm:text-[13px]">
          <span className="font-display font-bold text-ink">Sypher+</span> — a glowing profile, custom accent &amp;
          unlimited swag from{" "}
          <Link to="/pay" className="font-bold text-accent hover:underline">
            $4.99/mo
          </Link>
        </p>
        <Link
          to="/pay"
          className="shrink-0 rounded-xl bg-accent px-3 py-1 text-[11px] font-bold text-white transition hover:bg-acc2 active:scale-95 sm:px-3.5 sm:text-xs"
        >
          Upgrade →
        </Link>
      </div>
    </div>
  );
}
