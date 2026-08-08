// Account modal — open registration / login with the same form for users and
// admins (admins are accounts with the 'admin' role). Owns its form + error
// state; the parent supplies the async submit that does the real work.
import { useState } from "react";
import Modal from "../Modal";

interface Props {
  open: boolean;
  mode: "login" | "register";
  onClose: () => void;
  onSwitchMode: () => void;
  onSubmit: (username: string, password: string) => Promise<void>;
}

export default function AuthModal({ open, mode, onClose, onSwitchMode, onSubmit }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!username.trim() || !password) return setErr("Enter a username and password.");
    setBusy(true);
    setErr(null);
    try {
      await onSubmit(username.trim(), password);
      setUsername("");
      setPassword("");
      onClose();
    } catch (e) {
      setErr((e as Error).message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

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
        <input
          className="input"
          placeholder="Username (letters, numbers, _)"
          maxLength={32}
          autoCapitalize="none"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          className="input"
          type="password"
          placeholder={mode === "register" ? "Password (min 6 characters)" : "Password"}
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void submit()}
        />
        {err && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{err}</p>}
        <button onClick={() => void submit()} disabled={busy} className="btn-primary w-full disabled:opacity-60">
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
