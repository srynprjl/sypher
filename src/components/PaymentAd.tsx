import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";

export default function PaymentAd() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 h-11 overflow-hidden sm:h-12">
      <div className="relative flex h-full items-center justify-center gap-2 bg-gradient-to-r from-[#1b1140] via-[#2b1a5e] to-[#0f2942] px-3 sm:gap-3 sm:px-4">
        {/* moving aurora shine */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="h-full w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-accent/25 to-transparent" />
        </div>
        {/* soft top glow */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyanx/60 to-transparent" />
        <Sparkles className="hidden h-4 w-4 shrink-0 text-cyanx sm:block" />
        <p className="truncate text-xs font-semibold tracking-tight text-ink/90 sm:text-[13px]">
          <span className="font-display font-bold text-ink">Nefonym+</span> — a glowing profile, custom accent &amp;
          unlimited swag from{" "}
          <Link to="/pay" className="font-bold text-cyanx hover:underline">
            $4.99/mo
          </Link>
        </p>
        <Link
          to="/pay"
          className="shrink-0 rounded-xl bg-gradient-to-r from-accent to-cyanx px-3 py-1 text-[11px] font-bold text-white shadow-glowSm transition hover:brightness-110 active:scale-95 sm:px-3.5 sm:text-xs"
        >
          Upgrade →
        </Link>
      </div>
    </div>
  );
}
