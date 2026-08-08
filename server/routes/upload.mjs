// Sypher upload routes + storage.
//
// Storage resolution (first match wins):
//   1. UPLOAD_DIR env — point this at your cPanel "webdisk" (e.g. a mounted
//      network drive at /home/you/webdisk/uploads) to keep files off the app's
//      disk.
//   2. ./uploads relative to the repo root — the default.
//
// Compression strategy: images are compressed on the CLIENT (canvas re-encode
// to WebP/JPEG before upload — see src/lib/media.ts) so no native image lib
// (sharp etc.) is needed on the server, which keeps cPanel installs trivial.
// The server's job is validation: size cap (MAX_UPLOAD_MB, default 8), MIME
// allowlist, random UUID filenames, and immutable static serving.
import express from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import rateLimit from "express-rate-limit";
import { fileURLToPath } from "node:url";
import * as dbChannels from "../db/channels.mjs";
import { clamp, resolveIdentity } from "./helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const UPLOAD_DIR = path.resolve(
  process.env.UPLOAD_DIR || path.join(__dirname, "..", "..", "uploads")
);
export const MAX_UPLOAD = Number(process.env.MAX_UPLOAD_MB || 8) * 1024 * 1024;

// Extension is derived from the MIME type, never from the client-supplied
// filename (which is attacker-controlled).
const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/wav": "wav",
  "video/webm": "webm",
  "video/mp4": "mp4",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "application/json": "json",
  "application/zip": "zip",
  "application/octet-stream": "bin",
};

const kindOf = (mime) =>
  mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : mime.startsWith("video/") ? "video" : "file";

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = EXT_BY_MIME[file.mimetype] || "bin";
    cb(null, `${crypto.randomUUID()}.${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD, files: 1 },
  fileFilter: (req, file, cb) => {
    const ok = Boolean(EXT_BY_MIME[file.mimetype]);
    cb(ok ? null : new Error("Unsupported file type"), ok);
  },
});

const uploadLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

// The only accepted attachment shape for messages. url must be one of ours.
const UPLOADED_FILE_RE = /^[0-9a-f-]{36}\.[a-z0-9]+$/;

export function sanitizeAttachment(raw) {
  if (!raw || typeof raw !== "object") return null;
  const url = typeof raw.url === "string" ? raw.url : "";
  if (!url.startsWith("/api/uploads/")) return null;
  const name = url.slice("/api/uploads/".length);
  if (!UPLOADED_FILE_RE.test(name)) return null;
  return {
    url,
    name: String(raw.name || name).slice(0, 120),
    size: Number(raw.size) || 0,
    mime: String(raw.mime || "application/octet-stream").slice(0, 64),
    kind: String(raw.kind || kindOf(String(raw.mime || ""))).slice(0, 12),
  };
}

// Remove a stored file by its /api/uploads/... url. Used when a message with an
// attachment is deleted, so orphaned files don't pile up. Path traversal is
// impossible: the basename must match the strict UUID regex above.
export function deleteUploadByUrl(url) {
  try {
    if (!url || typeof url !== "string" || !url.startsWith("/api/uploads/")) return;
    const name = url.slice("/api/uploads/".length);
    if (!UPLOADED_FILE_RE.test(name)) return;
    const abs = path.resolve(UPLOAD_DIR, name);
    if (abs.startsWith(UPLOAD_DIR)) fs.unlinkSync(abs);
  } catch {
    /* file already gone — fine */
  }
}

export function uploadRoutes() {
  const router = express.Router();

  // POST /api/upload — multipart field "file" + form field "channelId".
  router.post("/upload", uploadLimiter, upload.single("file"), async (req, res) => {
    const channelId = clamp(req.body?.channelId, 1, 1e9, 0);
    const channel = channelId ? await dbChannels.getChannel(channelId) : null;
    if (!channel) return res.status(400).json({ error: "A valid channel is required" });
    if (!req.file) return res.status(400).json({ error: "No file received" });
    resolveIdentity(req, res); // ensure the guest session exists (rate/audit)
    const url = `/api/uploads/${req.file.filename}`;
    res.status(201).json({
      url,
      name: String(req.file.originalname || req.file.filename).slice(0, 120),
      size: req.file.size,
      mime: req.file.mimetype,
      kind: kindOf(req.file.mimetype),
    });
  });

  // Multer raises its own errors (size, filter) — turn them into clean JSON
  // responses instead of a bare 500.
  router.use((err, req, res, next) => {
    if (err && err.code === "LIMIT_FILE_SIZE")
      return res.status(413).json({ error: `File too large (max ${MAX_UPLOAD / 1048576} MB)` });
    if (err && err.message === "Unsupported file type")
      return res.status(415).json({ error: "Unsupported file type" });
    return next(err);
  });

  return router;
}

// Immutable static serving: filenames are random UUIDs, so far-future caching is
// safe. No directory listings, no dotfiles, and 404s on anything outside.
export const uploadsStatic = express.static(UPLOAD_DIR, {
  index: false,
  dotfiles: "deny",
  maxAge: "7d",
  immutable: true,
  fallthrough: false,
});
