import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, CreditCard, Lock, PartyPopper, ShieldCheck } from "lucide-react";
import { submitPayment } from "../lib/api";

function formatCard(v: string) {
  return v
    .replace(/\D/g, "")
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, "$1 ");
}

export default function PayPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [card, setCard] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [phase, setPhase] = useState<"form" | "processing" | "done">("form");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ payment_id: number; joke: string } | null>(null);

  async function handlePay() {
    setError(null);
    if (!name.trim()) return setError("Enter the name on the card (a fake one is fine).");
    if (!email.trim()) return setError("Enter an email (we will absolutely not use it).");
    if (card.replace(/\s/g, "").length < 13) return setError("Card number looks incomplete.");
    if (!/^\d{2}\/\d{2}$/.test(expiry)) return setError("Expiry must look like MM/YY.");
    if (cvv.length < 3) return setError("CVV needs at least 3 digits.");

    setPhase("processing");
    await new Promise((r) => setTimeout(r, 1800)); // fake processing
    try {
      const r = await submitPayment({
        name: name.trim(),
        email: email.trim(),
        cardNumber: card.replace(/\s/g, ""),
        expiry,
        cvv,
      });
      setResult({ payment_id: r.payment_id, joke: r.joke });
      setPhase("done");
    } catch (e) {
      setError((e as Error).message || "Something went wrong (shocking).");
      setPhase("form");
    }
  }

  if (phase === "done" && result) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="card w-full max-w-md p-10 text-center"
        >
          <motion.div
            initial={{ rotate: -12, scale: 0 }}
            animate={{ rotate: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 12, delay: 0.1 }}
            className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 shadow-xl shadow-emerald-500/30"
          >
            <PartyPopper className="h-10 w-10 text-base" />
          </motion.div>
          <h1 className="mt-6 text-2xl font-extrabold tracking-tight">Welcome to the club! 🎉</h1>
          <p className="mt-2 text-sm leading-relaxed text-dim">
            Payment <span className="font-mono text-ink">#{result.payment_id}</span> recorded.{" "}
            {result.joke}
          </p>
          <p className="mt-3 rounded-xl bg-white/5 p-3 text-xs text-faint">
            <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-400" />
            For the record: no money was charged, no card was stored — only hashed metadata was logged
            (because the admin asked for a paper trail of this very serious payment system).
          </p>
          <Link to="/" className="btn-primary mt-6 w-full">
            Back to the club
          </Link>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="grid min-h-full place-items-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="card w-full max-w-md p-8"
      >
        <Link to="/" className="mb-4 inline-flex items-center gap-1.5 text-xs text-dim hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> back to the club
        </Link>

        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-amber-500/20">
            <CreditCard className="h-6 w-6 text-amber-950" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">
              Join the Club — <span className="text-gold">$999</span>
            </h1>
            <p className="text-xs text-dim">A once-in-a-lifetime deal. (It never really happens.)</p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
          💀 <b>Important:</b> this is a <b>joke payment page</b>. Enter any data you like — the fields are
          logged server-side (hashed) and nothing is charged, ever.
        </div>

        <div className="mt-5 space-y-3.5">
          <div>
            <label className="label">Name on card</label>
            <input className="input mt-1.5" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Tony Stark" />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input mt-1.5" value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} placeholder="iam@ironman.com" />
          </div>
          <div>
            <label className="label">Card number</label>
            <input
              className="input mt-1.5 font-mono"
              value={card}
              inputMode="numeric"
              onChange={(e) => setCard(formatCard(e.target.value))}
              placeholder="4242 4242 4242 4242"
            />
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
              />
            </div>
          </div>

          {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">{error}</p>}

          <button onClick={() => void handlePay()} disabled={phase === "processing"} className="btn-gold w-full !py-3 text-base">
            {phase === "processing" ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-950/30 border-t-amber-950" />
                Processing your non-existent payment…
              </>
            ) : (
              <>Pay $999.00 · Become a legend</>
            )}
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-faint">
            <Lock className="h-3 w-3" /> 256-bit joke encryption · no real money moves · terms apply (they don’t)
          </p>
        </div>
      </motion.div>
    </div>
  );
}
