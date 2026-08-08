// Client-side media helpers.
//
// Compression philosophy: images are re-encoded to WebP/JPEG on the CLIENT via
// <canvas> before upload (downscaled to maxDim, quality 0.8). This keeps the
// server dependency-free (no sharp/native libs → trivial cPanel installs) and
// shrinks what actually hits your storage (webdisk or uploads/).
//
// Voice messages use MediaRecorder (webm/opus) — small already, uploaded as-is.

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const v = n / 1024 ** i;
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

// Downscale + re-encode an image file to WebP (fallback JPEG). Returns a new
// File, or null when the browser can't decode the input.
export async function compressImage(file: File, maxDim = 1600, quality = 0.8): Promise<File | null> {
  if (!file.type.startsWith("image/")) return file;
  // GIFs and tiny files pass through — re-encoding would only add loss.
  if (file.type === "image/gif" || file.size < 64 * 1024) return file;

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode failed"));
      el.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, w, h);

    const wantsWebp = canvas.toDataURL("image/webp").startsWith("data:image/webp");
    const mime = wantsWebp ? "image/webp" : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, mime, quality)
    );
    if (!blob) return file;
    const base = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${base}.${wantsWebp ? "webp" : "jpg"}`, { type: mime });
  } catch {
    return file; // decode failed — let the server accept the original
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Voice message recording. startVoiceRecording() grabs the mic and returns a
// handle with stop() + done (a promise for the final blob). Tap-to-record:
// call start, show a timer, and call stop() when the user taps again — or the
// maxMs auto-stop kicks in. Returns null when permission is denied or the
// browser lacks MediaRecorder.
export interface VoiceRecording {
  stop: () => void;
  done: Promise<{ blob: Blob; mime: string } | null>;
}

export async function startVoiceRecording(maxMs = 60_000): Promise<VoiceRecording | null> {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    return null; // permission denied
  }
  const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
  const rec = new MediaRecorder(stream, { mimeType: mime });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const done = new Promise<{ blob: Blob; mime: string } | null>((resolve) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: rec.mimeType || mime });
      resolve(blob.size > 0 ? { blob, mime: rec.mimeType || mime } : null);
    };
    rec.onerror = () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(null);
    };
  });
  rec.start();
  // Auto-stop at maxMs (60s) — plenty for a voice note.
  const timer = setTimeout(() => {
    if (rec.state !== "inactive") rec.stop();
  }, maxMs);
  return {
    stop: () => {
      clearTimeout(timer);
      if (rec.state !== "inactive") rec.stop();
    },
    done,
  };
}

// Best-effort download of a remote GIF (Giphy) so we can upload + attach it
// like any other media. Returns a File, or null when CORS/network blocks it.
export async function remoteToFile(url: string, name: string, mime: string): Promise<File | null> {
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return new File([blob], name, { type: blob.type || mime });
  } catch {
    return null;
  }
}
