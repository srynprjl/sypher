import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Fingerprint, Globe, MapPin, Monitor, Route } from "lucide-react";
import type { TrackingInfo } from "../lib/types";
import { getMyTracking, recordVisit } from "../lib/api";
import { formatFull } from "../lib/format";

export default function MePage() {
  const [tracking, setTracking] = useState<TrackingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void recordVisit("/me");
    getMyTracking()
      .then(setTracking)
      .catch(() => setError("Backend inactive — tracking data unavailable right now."));
  }, []);

  const loc = tracking?.location;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-white shadow-lg shadow-black/30">
          <Fingerprint className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#f2f3f5]">Your footprint</h1>
          <p className="text-xs text-dim">Everything this site knows about you — yours alone to see.</p>
        </div>
        <Link to="/" className="btn-ghost ml-auto text-xs">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to chat
        </Link>
      </div>

      {error && (
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {tracking && (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="card p-5">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-faint">
                <Globe className="h-3.5 w-3.5" /> IP address
              </p>
              <p className="mt-2 font-mono text-lg font-semibold text-ink">{tracking.ip || "unknown"}</p>
            </div>
            <div className="card p-5">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-faint">
                <MapPin className="h-3.5 w-3.5" /> Location
              </p>
              <p className="mt-2 text-lg font-semibold">
                {[loc?.city, loc?.region, loc?.country].filter(Boolean).join(", ") || "Unknown"}
              </p>
            </div>
            <div className="card p-5">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-faint">
                <Monitor className="h-3.5 w-3.5" /> Browser
              </p>
              <p className="mt-2 line-clamp-2 break-all text-sm text-ink/85">{tracking.user_agent}</p>
            </div>
            <div className="card p-5">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-faint">
                <Fingerprint className="h-3.5 w-3.5" /> Session id
              </p>
              <p className="mt-2 break-all font-mono text-xs text-ink/85">{tracking.session_id}</p>
            </div>
          </div>

          <h2 className="mt-8 flex items-center gap-2 text-sm font-bold">
            <Route className="h-4 w-4 text-accent" /> Your visit history
          </h2>
          <div className="card mt-3 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-edge bg-white/[0.03] text-faint">
                <tr>
                  <th className="px-3 py-2.5">When</th>
                  <th className="px-3 py-2.5">Page</th>
                  <th className="px-3 py-2.5">Location</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge/60">
                {tracking.visits.map((v) => (
                  <tr key={v.id} className="hover:bg-white/[0.03]">
                    <td className="px-3 py-2.5 text-dim">{formatFull(v.created_at)}</td>
                    <td className="px-3 py-2.5 font-mono text-ink/85">{v.path}</td>
                    <td className="px-3 py-2.5 text-dim">
                      {[v.city, v.region, v.country].filter(Boolean).join(", ") || "—"}
                    </td>
                  </tr>
                ))}
                {tracking.visits.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-3 py-6 text-center text-faint">
                      No visits recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-faint">
            Why does this exist? Nefonym logs visitor metadata (IP, approximate location, device) for abuse
            prevention, rate limiting and moderation. This page shows only <em>your</em> session’s data —
            nobody else can see it. The site admin can see aggregate logs in the admin console.
          </p>
        </>
      )}
    </div>
  );
}
