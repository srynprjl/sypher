import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";

export default function PaymentAd() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 h-11 overflow-hidden sm:h-12">
      <div className="relative flex h-full items-center justify-center gap-2 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 px-3 sm:gap-3 sm:px-4">
        {/* moving shine */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="h-full w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-white/25 to-transparent" />
        </div>
        <Sparkles className="hidden h-4 w-4 shrink-0 text-amber-950 sm:block" />
        <p className="truncate text-xs font-extrabold tracking-tight text-amber-950 sm:text-[13px]">
          Pay <span className="font-black">$999</span> to join the club — lifetime membership, VIP badge &amp;
          unlimited swag.{" "}
          <span className="hidden sm:inline">One-time offer. Totally real. (It isn’t.)</span>
        </p>
        <Link
          to="/pay"
          className="shrink-0 rounded-lg bg-amber-950 px-2.5 py-1 text-[11px] font-extrabold text-amber-300 shadow transition hover:scale-105 active:scale-95 sm:px-3 sm:text-xs"
        >
          Join now →
        </Link>
      </div>
    </div>
  );
}
