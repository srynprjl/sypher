// Manage-server modal (owner / admin) — rename, description, welcome message,
// cooldown, visibility, invite link and delete. Owns its form + error state.
import { useEffect, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import type { ServerFields } from "../../lib/api";
import { clampCooldown } from "../../lib/format";
import type { ServerInfo, ServerVisibility } from "../../lib/types";
import Modal from "../Modal";
import VisibilityPicker from "./VisibilityPicker";

interface Props {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  server: ServerInfo | null;
  onSubmit: (fields: ServerFields) => Promise<void>;
  onDelete: () => Promise<void>;
  onCopyInvite: () => void;
  inviteCopied: boolean;
}

export default function ManageServerModal({
  open,
  onClose,
  isAdmin,
  server,
  onSubmit,
  onDelete,
  onCopyInvite,
  inviteCopied,
}: Props) {
  const [form, setForm] = useState({
    name: "",
    description: "",
    welcome_text: "",
    visibility: "link" as ServerVisibility,
    cooldown: "5",
    slug: "",
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (open && server) {
      setForm({
        name: server.name,
        description: server.description,
        welcome_text: server.welcome_text || "",
        visibility: server.visibility,
        cooldown: String(server.cooldown_seconds),
        slug: server.slug || "",
      });
      setErr(null);
    }
  }, [open, server]);

  const submit = async () => {
    const name = form.name.trim();
    if (!name) return setErr("Server name can't be empty");
    setBusy(true);
    setErr(null);
    try {
      await onSubmit({
        name,
        description: form.description.trim(),
        welcome_text: form.welcome_text.trim(),
        cooldown_seconds: clampCooldown(form.cooldown),
        visibility: form.visibility,
        // Custom invite link: /c/<slug>. Empty clears it back to the uuid link.
        slug: form.slug.trim() ? form.slug.trim().toLowerCase() : null,
      });
      onClose();
    } catch (e) {
      setErr((e as Error).message || "Could not save changes");
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    setDeleting(true);
    setErr(null);
    try {
      await onDelete();
      onClose();
    } catch (e) {
      setErr((e as Error).message || "Could not delete the server");
    } finally {
      setDeleting(false);
    }
  };

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={server ? `Manage ${server.name}` : "Manage server"}
      subtitle="Settings apply to everyone in the room."
    >
      <div className="space-y-3">
        <input
          className="input"
          placeholder="Server name"
          maxLength={60}
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
        />
        <input
          className="input"
          placeholder="Description"
          maxLength={240}
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
        />
        <textarea
          className="input resize-none"
          placeholder="Welcome message shown on the join screen"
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
          <span className="label">Custom invite link</span>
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
              ? `Shareable link: /c/${form.slug.trim().toLowerCase()} — empty it to use the default /s link.`
              : "Set a short custom link like /c/my-room. Letters, numbers and dashes only."}
          </p>
        </div>
        {err && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{err}</p>}
        <button onClick={() => void submit()} disabled={busy} className="btn-primary w-full disabled:opacity-60">
          {busy ? "Saving…" : "Save changes"}
        </button>
        <div className="flex items-center gap-2">
          <button onClick={onCopyInvite} className="btn-ghost flex-1">
            <Copy className="h-4 w-4" /> {inviteCopied ? "Copied!" : "Copy invite link"}
          </button>
          <button onClick={() => void del()} disabled={deleting} className="btn-danger flex-1 disabled:opacity-60">
            <Trash2 className="h-4 w-4" /> {deleting ? "Deleting…" : "Delete server"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
