// Account modal — open registration / login with the same form for users and
// admins (admins are accounts with the 'admin' role). Form state is handled by
// @tanstack/react-form (fields + validation + submit), and the parent supplies
// the async submit that does the real API work.
import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import Modal from "../Modal";

interface Props {
  open: boolean;
  mode: "login" | "register";
  onClose: () => void;
  onSwitchMode: () => void;
  onSubmit: (username: string, password: string) => Promise<void>;
}

export default function AuthModal({ open, mode, onClose, onSwitchMode, onSubmit }: Props) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const form = useForm({
    defaultValues: { username: "", password: "" },
    onSubmit: async ({ value }) => {
      if (!value.username.trim() || !value.password) {
        setErr("Enter a username and password.");
        return;
      }
      setBusy(true);
      setErr(null);
      try {
        await onSubmit(value.username.trim(), value.password);
        form.reset();
        onClose();
      } catch (e) {
        setErr((e as Error).message || "Something went wrong");
      } finally {
        setBusy(false);
      }
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "register" ? "Create an account" : "Log in"}
      subtitle={
        mode === "register"
          ? "Free forever. Create servers, make them public or invite-only, and sync your rooms everywhere."
          : "Welcome back — your rooms are waiting."
      }
    >
      <div className="space-y-3">
        <form.Field name="username">
          {(field) => (
            <input
              className="input"
              placeholder="Username (letters, numbers, _)"
              maxLength={32}
              autoCapitalize="none"
              autoComplete="username"
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
            />
          )}
        </form.Field>
        <form.Field name="password">
          {(field) => (
            <input
              className="input"
              type="password"
              placeholder={mode === "register" ? "Password (min 6 characters)" : "Password"}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void form.handleSubmit()}
            />
          )}
        </form.Field>
        {err && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{err}</p>}
        <button onClick={() => void form.handleSubmit()} disabled={busy} className="btn-primary w-full disabled:opacity-60">
          {busy ? "One moment…" : mode === "register" ? "Sign up" : "Log in"}
        </button>
        <p className="text-center text-xs text-dim">
          {mode === "register" ? "Already have an account?" : "New here?"}{" "}
          <button className="font-semibold text-accent hover:underline" onClick={onSwitchMode}>
            {mode === "register" ? "Log in" : "Create an account"}
          </button>
        </p>
      </div>
    </Modal>
  );
}
