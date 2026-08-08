import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Crown,
  Gem,
  Lock,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { submitPayment } from "../lib/api";
import { PLANS } from "../lib/types";
import { Button } from "../components/ui/button";

const BRAND_META: Record<string, { label: string; cls: string }> = {
  visa: { label: "VISA", cls: "text-[#1a1f71]" },
  mastercard: { label: "Mastercard", cls: "text-[#eb001b]" },
  amex: { label: "AMEX", cls: "text-[#2e77bc]" },
  discover: { label: "Discover", cls: "text-[#ff6000]" },
};

function formatCard(v: string) {
  return v
    .replace(/\D/g, "")
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, "$1 ");
}

function detectBrand(digits: string): keyof typeof BRAND_META {
  const n = digits.replace(/\D/g, "");
  if (/^4/.test(n)) return "visa";
  if (/^5[1-5]/.test(n)) return "mastercard";
  if (/^3[47]/.test(n)) return "amex";
  if (/^6/.test(n)) return "discover";
  return "visa";
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

const PLAN_ICON: Record<string, typeof Zap> = { boost: Sparkles, premium: Crown, legend: Gem };

export default function PayPage() {
  const [plan, setPlan] = useState<string>("premium");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [card, setCard] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [phase, setPhase] = useState<"form" | "processing" | "done">("form");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ payment_id: number; plan: string; amount: number } | null>(null);

  const chosen = PLANS.find((p) => p.id === plan) || PLANS[1];
  const brand = useMemo(() => detectBrand(card), [card]);
  const brandMeta = BRAND_META[brand];

  async function handlePay() {
    setError(null);
    if (!name.trim()) return setError("Enter the name on the card.");
    if (!email.trim() || !email.includes("@")) return setError("Enter a valid email for your receipt.");
    if (card.replace(/\s/g, "").length < 13) return setError("Card number looks incomplete.");
    if (!/^\d{2}\/\d{2}$/.test(expiry)) return setError("Expiry must look like MM/YY.");
    if (cvv.length < 3) return setError("CVV needs at least 3 digits.");

    setPhase("processing");
    await new Promise((r) => setTimeout(r, 1800)); // simulated authorization
    try {
      const r = await submitPayment({
        name: name.trim(),
        email: email.trim(),
        cardNumber: card.replace(/\s/g, ""),
        expiry,
        cvv,
        plan,
      });
      setResult({ payment_id: r.payment_id, plan: r.plan, amount: r.amount });
      setPhase("done");
    } catch (e) {
      setError((e as Error).message || "Payment could not be completed.");
      setPhase("form");
    }
  }

  // ── receipt (invoice-style) ──
  if (phase === "done" && result) {
    const date = new Date();
    return (
      <div className="grid min-h-full place-items-center p-4 sm:p-6">
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="card w-full max-w-md overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-online via-rosex to-accent" />
          <div className="p-8">
            <div className="flex items-center justify-between">
              <span className="font-display text-lg font-bold tracking-tight">
                Nefonym<span className="text-accent">+</span>
              </span>
              <span className="pill text-online">
                <BadgeCheck className="h-3 w-3" /> Paid
              </span>
            </div>
            <div className="mt-6 text-center">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 220, damping: 14, delay: 0.1 }}
                className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-online to-rosex text-white shadow-glowSm"
              >
                <Check className="h-8 w-8" />
              </motion.div>
              <h1 className="font-display mt-4 text-2xl font-bold tracking-tight">Thank you, {name.split(" ")[0]}</h1>
              <p className="mt-1 text-sm text-dim">
                Your <span className="font-semibold text-ink">{result.plan}</span> membership is active.
              </p>
            </div>

            <div className="mt-6 rounded-2xl border border-edge/70 bg-inputbg p-5">
              <div className="flex justify-between py-1 text-sm">
                <span className="text-dim">Plan</span>
                <span className="font-semibold">{result.plan}</span>
              </div>
              <div className="flex justify-between py-1 text-sm">
                <span className="text-dim">Amount</span>
                <span className="font-semibold">{money(result.amount)}</span>
              </div>
              <div className="flex justify-between py-1 text-sm">
                <span className="text-dim">Order</span>
                <span className="font-mono text-xs text-dim">#{result.payment_id.toString().padStart(6, "0")}</span>
              </div>
              <div className="flex justify-between py-1 text-sm">
                <span className="text-dim">Date</span>
                <span className="text-dim">{date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}</span>
              </div>
              <div className="my-2 h-px bg-edge" />
              <div className="flex justify-between py-1 text-sm">
                <span className="text-dim">Billed to</span>
                <span className="max-w-[55%] truncate text-right">{email}</span>
              </div>
              <div className="flex justify-between py-1 text-sm">
                <span className="text-dim">Card</span>
                <span className="font-mono text-xs">{brandMeta.label.toUpperCase()} •••• {card.replace(/\D/g, "").slice(-4)}</span>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-faint">
              <Lock className="h-3 w-3" /> Secured with 256-bit encryption
            </div>
            <Link to="/" className="btn-primary mt-3 w-full">
              Back to the club
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="grid min-h-full place-items-center p-4 sm:p-6">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card w-full max-w-3xl overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-accent via-rosex to-gold" />
        <div className="p-6 sm:p-8">
          <Link to="/" className="mb-5 inline-flex items-center gap-1.5 text-xs text-dim hover:text-ink">
            <ArrowLeft className="h-3.5 w-3.5" /> back to the club
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-accent to-rosex text-white shadow-glow">
              <Crown className="h-6 w-6" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight">
                Nefonym<span className="text-accent">+</span>
              </h1>
              <p className="text-xs text-dim">Membership — a little polish for your corner of the void.</p>
            </div>
          </div>

          {/* plan picker */}
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {PLANS.map((p) => {
              const Icon = PLAN_ICON[p.id] || Sparkles;
              const active = plan === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setPlan(p.id)}
                  className={`relative rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? "border-accent/70 bg-accent/10 shadow-glowSm"
                      : "border-edge bg-inputbg hover:border-accent/40"
                  }`}
                >
                  {p.id === "legend" && (
                    <span className="absolute -top-2 right-3 rounded-full bg-gradient-to-r from-gold to-orange-400 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-[#3a2b00]">
                      Best value
                    </span>
                  )}
                  <Icon className={`h-5 w-5 ${active ? "text-accent" : "text-dim"}`} />
                  <p className="mt-2 font-display text-base font-bold">{p.label}</p>
                  <p className="mt-0.5 text-lg font-bold">
                    {money(p.price)}
                    {p.monthly && <span className="text-xs font-normal text-faint">/mo</span>}
                  </p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-dim">{p.blurb}</p>
                  {active && (
                    <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-accent text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_240px]">
            {/* card form */}
            <div className="space-y-3.5">
              <div>
                <label className="label">Name on card</label>
                <input className="input mt-1.5" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ada Lovelace" autoComplete="cc-name" />
              </div>
              <div>
                <label className="label">Email (for your receipt)</label>
                <input className="input mt-1.5" value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} placeholder="ada@example.com" autoComplete="email" />
              </div>
              <div>
                <label className="label">Card number</label>
                <div className="relative mt-1.5">
                  <input
                    className="input pr-16 font-mono"
                    value={card}
                    inputMode="numeric"
                    onChange={(e) => setCard(formatCard(e.target.value))}
                    placeholder="4242 4242 4242 4242"
                    autoComplete="cc-number"
                  />
                  {card.replace(/\D/g, "").length >= 4 && (
                    <span className={`absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-black tracking-tight ${brandMeta.cls}`}>
                      {brandMeta.label.toUpperCase()}
                    </span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Expiry</label>
                  <input
                    className="input mt-1.5 font-mono"
                    value={expiry}
                    maxLength={5}
                    onChange={(e) => {
                      let v = e.target.value.replace(/\D/g, "").slice(0, 4);
                      if (v.length > 2) v = v.slice(0, 2) + "/" + v.slice(2);
                      setExpiry(v);
                    }}
                    placeholder="MM/YY"
                    autoComplete="cc-exp"
                  />
                </div>
                <div>
                  <label className="label">CVV</label>
                  <input
                    className="input mt-1.5 font-mono"
                    value={cvv}
                    maxLength={4}
                    inputMode="numeric"
                    onChange={(e) => setCvv(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="123"
                    autoComplete="cc-csc"
                  />
                </div>
              </div>

              {error && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{error}</p>}

              <Button onClick={() => void handlePay()} disabled={phase === "processing"} size="lg" className="w-full text-base">
                {phase === "processing" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Authorizing payment…
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" /> Pay {money(chosen.price)} · {chosen.label}
                  </>
                )}
              </Button>
            </div>

            {/* order summary */}
            <div className="h-fit rounded-2xl border border-edge/70 bg-inputbg p-4">
              <h3 className="label">Order summary</h3>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-dim">{chosen.label} membership</span>
                  <span>{money(chosen.price)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dim">Taxes</span>
                  <span className="text-online">$0.00</span>
                </div>
                <div className="my-1 h-px bg-edge" />
                <div className="flex justify-between font-bold">
                  <span>Total due today</span>
                  <span>{money(chosen.price)}</span>
                </div>
              </div>
              <ul className="mt-4 space-y-1.5 text-[11px] text-dim">
                <li className="flex items-center gap-1.5">
                  <Check className="h-3 w-3 text-online" /> Instant activation
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="h-3 w-3 text-online" /> Cancel anytime
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="h-3 w-3 text-online" /> {chosen.monthly ? "Billed monthly" : "One-time payment"}
                </li>
              </ul>
            </div>
          </div>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-faint">
            <ShieldCheck className="h-3 w-3 text-online" /> Transactions are encrypted end-to-end with 256-bit TLS.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
