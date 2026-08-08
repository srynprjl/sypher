// Create-server modal — owns its form + error state; the parent supplies the
// async submit (which also copies the invite link on success).
import { useEffect, useState } from "react";
import type { ServerFields } from "../../lib/api";
import { clampCooldown } from "../../lib/format";
import type { ServerVisibility } from "../../lib/types";
import Modal from "../Modal";
import VisibilityPicker from "./VisibilityPicker";

interface Props {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  onSubmit: (fields: ServerFields) => Promise<void>;
}

const EMPTY = { name: "", description: "", welcome_text: "", visibility: "link" as ServerVisibility, cooldown: "5", slug: "" };

export default function CreateServerModal({ open, onClose, isAdmin, onSubmit }: Props) {
  const [form, setForm] = useState(EMPTY);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setForm(EMPTY);
  }, [open]);

  const submit = async () => {
    const name = form.name.trim();
    if (!name) return setErr("Give your server a name.");
    setBusy(true);
    setErr(null);
    try {
      await onSubmit({
        name,
        description: form.description.trim(),
        welcome_text: form.welcome_text.trim(),
        cooldown_seconds: clampCooldown(form.cooldown),
        visibility: form.visibility,
        slug: form.slug.trim() ? form.slug.trim().toLowerCase() : null,
      });
      onClose();
    } catch (e) {
      setErr((e as Error).message || "Could not create the server");
    } finally {
      setBusy(false);
    }
  };

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <Modal open={open} onClose={onClose} title="Create a server" subtitle="A #general channel is added automatically.">
      <div className="space-y-3">
        <input
          className="input"
          placeholder="Server name"
          maxLength={60}
          autoFocus
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
        />
        <input
          className="input"
          placeholder="Description (optional)"
          maxLength={240}
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
        />
        <textarea
          className="input resize-none"
          placeholder="Welcome message — shown to people joining (optional)"
          maxLength={400}
          rows={2}
          value={form.welcome_text}
          onChange={(e) => set("welcome_text", e.target.value)}
        />
        <div className="flex items-center gap-2">
          <span className="label">Cooldown (s):</span>
          <input
            type="number"
            min={0}
            max={120}
            className="input w-24"
            value={form.cooldown}
            onChange={(e) => set("cooldown", e.target.value)}
          />
        </div>
        <VisibilityPicker value={form.visibility} onChange={(v) => set("visibility", v)} isAdmin={isAdmin} />
        <div>
          <span className="label">Custom invite link (optional)</span>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-dim">/c/</span>
            <input
              className="input flex-1"
              placeholder="my-room"
              maxLength={32}
              value={form.slug}
              onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
            />
          </div>
          <p className="mt-1 text-[11px] text-faint">
            {form.slug.trim()
              ? `Shareable link: /c/${form.slug.trim().toLowerCase()}`
              : "Set a short custom link like /c/my-room, or leave empty for the auto-generated one."}
          </p>
        </div>
        {err && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{err}</p>}
        <button onClick={() => void submit()} disabled={busy} className="btn-primary w-full disabled:opacity-60">
          {busy ? "Creating…" : "Create server"}
        </button>
      </div>
    </Modal>
  );
}
