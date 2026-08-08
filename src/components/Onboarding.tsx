// First-visit onboarding — 4 steps (intro → display name → features → done).
// Owns its step + name-draft state; the parent decides when to show it and
// what "finish" means (persisting the once-per-device flag).
import { useState } from "react";
import { Check, Compass, LogIn, Plus, Sparkles } from "lucide-react";
import Modal from "./Modal";

interface Props {
  open: boolean;
  onFinish: () => void;
  onApplyName: (name: string) => void;
  onBrowse: () => void;
  onAuth: () => void;
}

export default function Onboarding({ open, onFinish, onApplyName, onBrowse, onAuth }: Props) {
  const [step, setStep] = useState(0);
  const [draftName, setDraftName] = useState("");

  return (
    <Modal open={open} onClose={onFinish} title="">
      <div key={step} className="animate-fadeUp">
        {step === 0 && (
          <div className="text-center">
            <span className="mx-auto grid h-20 w-20 animate-float place-items-center rounded-3xl bg-gradient-to-br from-accent to-rosex text-3xl font-black text-white shadow-glow">
              N
            </span>
            <h1 className="font-display mt-5 text-3xl font-bold tracking-tight text-ink">Your corner of the void</h1>
            <p className="mt-2 text-sm leading-relaxed text-dim">
              Nefonym is real-time chat, anonymous by default. No email, no phone number — just a name (or none) and
              somewhere to talk.
            </p>
            <button onClick={() => setStep(1)} className="btn-primary mt-6 w-full">
              Get started
            </button>
            <button onClick={onFinish} className="mt-2 text-xs text-faint hover:text-dim">
              Skip for now
            </button>
          </div>
        )}

        {step === 1 && (
          <div>
            <h2 className="font-display text-xl font-bold text-ink">What should we call you?</h2>
            <p className="mt-1 text-xs text-dim">
              This is your display name in chat. You can change it anytime — or stay anonymous forever.
            </p>
            <input
              autoFocus
              value={draftName}
              maxLength={32}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && setStep(2)}
              placeholder="Your display name (optional)"
              className="input mt-4"
            />
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => {
                  if (draftName.trim()) onApplyName(draftName.trim().slice(0, 32));
                  setStep(2);
                }}
                className="btn-primary flex-1"
              >
                Continue
              </button>
              <button
                onClick={() => {
                  onApplyName("");
                  setStep(2);
                }}
                className="btn-ghost"
              >
                Stay Anon
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <h2 className="font-display text-xl font-bold text-ink">What Nefonym can do</h2>
            <div className="mt-4 space-y-2.5">
              <div className="flex items-start gap-3 rounded-2xl border border-edge/70 bg-inputbg p-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
                  <Plus className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">Create rooms</p>
                  <p className="text-xs text-dim">
                    Free accounts can create servers, share invite links and pick who can find them.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-2xl border border-edge/70 bg-inputbg p-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-rosex/15 text-rosex">
                  <Compass className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">Find your people</p>
                  <p className="text-xs text-dim">
                    Browse the public directory and jump into any open room — no account needed.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-2xl border border-edge/70 bg-inputbg p-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-online/15 text-online">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">Syncs everywhere</p>
                  <p className="text-xs text-dim">Logged in? Your rooms follow you across every device.</p>
                </div>
              </div>
            </div>
            <button onClick={() => setStep(3)} className="btn-primary mt-5 w-full">
              Almost there
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="text-center">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-online to-rosex text-white shadow-glowSm">
              <Check className="h-8 w-8" />
            </span>
            <h2 className="font-display mt-4 text-xl font-bold text-ink">You're ready</h2>
            <p className="mt-1 text-sm text-dim">Jump in — the void is waiting.</p>
            <div className="mt-5 space-y-2">
              <button
                onClick={() => {
                  onFinish();
                  onBrowse();
                }}
                className="btn-primary w-full"
              >
                <Compass className="h-4 w-4" /> Browse public servers
              </button>
              <button
                onClick={() => {
                  onFinish();
                  onAuth();
                }}
                className="btn-ghost w-full"
              >
                <LogIn className="h-4 w-4" /> Create an account
              </button>
              <button onClick={onFinish} className="w-full text-xs text-faint hover:text-dim">
                Enter without an account
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
