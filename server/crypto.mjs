// Sypher message encryption (at-rest).
//
// Every message body is encrypted with AES-256-GCM before it is stored, using a
// key derived from ENCRYPTION_KEY (sha256), falling back to JWT_SECRET so
// existing installs keep working. Use a dedicated ENCRYPTION_KEY so you can
// rotate JWT_SECRET (which logs everyone out) without losing message history.
// The server always holds the key, so this protects against a database/backup
// leak — anyone who dumps the DB sees ciphertext, not chat. It is NOT
// end-to-end encryption: the server can still read messages (guests, history,
// moderation and invite links all depend on that). True E2E (sealed channels
// with per-room keys) is a separate feature — see the /docs site.
//
// Format: "v1.<iv:base64url>.<tag:base64url>.<ciphertext:base64url>"
import crypto from "node:crypto";

const ENC_SECRET = process.env.ENCRYPTION_KEY || process.env.JWT_SECRET || "dev-insecure-secret-change-me";
const KEY = crypto.createHash("sha256").update(`${ENC_SECRET}:sypher-messages`).digest();

export function encryptText(plain) {
  if (!plain) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const enc = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

// Returns the plaintext, or null when the value is missing/undecryptable (a
// corrupt or foreign value must never crash the message list).
export function decryptText(v) {
  if (!v || typeof v !== "string") return null;
  try {
    const [ver, ivB, tagB, dataB] = v.split(".");
    if (ver !== "v1") return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(ivB, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(dataB, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
