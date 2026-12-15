// Cloudflare Tunnel launcher — share the local Sypher UI on a public HTTPS URL.
//
// Quick tunnel (default, no Cloudflare account needed):
//   bun run dev        # in one terminal
//   bun run tunnel     # in another → prints https://<random>.trycloudflare.com
//
// Named tunnel (stable hostname, needs a tunnel token from the Cloudflare
// Zero Trust dashboard → Networks → Tunnels):
//   CLOUDFLARE_TUNNEL_TOKEN=eyJ... bun run tunnel
//
// Env:
//   TUNNEL_PORT              local port to expose (default: PORT or 3000)
//   CLOUDFLARE_TUNNEL_TOKEN  run a named tunnel with this token instead of a
//                            quick tunnel
//   CLOUDFLARED_BIN          path to an existing cloudflared binary
//
// If cloudflared is not installed, a copy is downloaded once to .bin/ (ignored
// by git) from the official GitHub release.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, writeFileSync, createWriteStream } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import http from "node:http";
import dotenv from "dotenv";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(ROOT, ".env") });
dotenv.config({ path: join(ROOT, ".env.local"), override: true });
const PORT = Number(process.env.TUNNEL_PORT || process.env.PORT) || 3000;
const TOKEN = (process.env.CLOUDFLARE_TUNNEL_TOKEN || "").trim();
const BIN_NAME = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
const LOCAL_BIN = join(ROOT, ".bin", BIN_NAME);

function onPath(cmd) {
  const probe = spawnSync(cmd, ["--version"], { stdio: "ignore" });
  return probe.status === 0;
}

function releaseUrl() {
  const arch = { x64: "amd64", arm64: "arm64", arm: "arm" }[process.arch];
  if (!arch) return null;
  if (process.platform === "linux") {
    return `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`;
  }
  if (process.platform === "darwin") {
    return `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-${arch}.tgz`;
  }
  if (process.platform === "win32" && process.arch === "x64") {
    return "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe";
  }
  return null;
}

async function download() {
  if (process.env.CLOUDFLARED_BIN && existsSync(process.env.CLOUDFLARED_BIN)) return process.env.CLOUDFLARED_BIN;
  if (existsSync(LOCAL_BIN)) return LOCAL_BIN;
  if (onPath("cloudflared")) return "cloudflared";

  const url = releaseUrl();
  if (!url) {
    console.error(`[tunnel] No prebuilt cloudflared for ${process.platform}/${process.arch}.`);
    console.error("[tunnel] Install it manually: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/");
    process.exit(1);
  }

  mkdirSync(dirname(LOCAL_BIN), { recursive: true });
  console.log(`[tunnel] cloudflared not found — downloading from ${url} ...`);

  if (url.endsWith(".tgz")) {
    const tgz = join(ROOT, ".bin", "cloudflared.tgz");
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(tgz));
    const untar = spawnSync("tar", ["-xzf", tgz, "-C", join(ROOT, ".bin")], { stdio: "inherit" });
    if (untar.status !== 0) throw new Error("could not extract cloudflared archive");
  } else {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
    writeFileSync(LOCAL_BIN, Buffer.from(await res.arrayBuffer()));
    if (process.platform !== "win32") chmodSync(LOCAL_BIN, 0o755);
  }
  if (!existsSync(LOCAL_BIN)) throw new Error("cloudflared file missing after download");
  console.log(`[tunnel] cloudflared ready: ${LOCAL_BIN}`);
  return LOCAL_BIN;
}

function checkLocal(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode !== undefined);
    });
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

let bin;
try {
  bin = await download();
} catch (err) {
  console.error(`[tunnel] ${err.message}`);
  process.exit(1);
}

if (!TOKEN) {
  const up = await checkLocal(PORT);
  if (!up) {
    console.error(`[tunnel] Nothing is listening on http://127.0.0.1:${PORT}.`);
    console.error("[tunnel] Start the app first: bun run dev   (or bun run build && bun run start)");
    console.error("[tunnel] Use TUNNEL_PORT=<port> if your server runs on another port.");
    process.exit(1);
  }
}

const args = TOKEN
  ? ["tunnel", "--no-autoupdate", "run", "--token", TOKEN]
  : ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${PORT}`];

console.log(
  TOKEN
    ? "[tunnel] starting named Cloudflare tunnel (CLOUDFLARE_TUNNEL_TOKEN set) ..."
    : `[tunnel] starting quick Cloudflare tunnel -> http://127.0.0.1:${PORT} ...`,
);

const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
let urlShown = false;

function handleLine(line) {
  const text = line.trimEnd();
  if (!text) return;
  const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  if (match && !urlShown) {
    urlShown = true;
    console.log("");
    console.log("──────────────────────────────────────────────────────────");
    console.log(`  Public URL:  ${match[0]}`);
    console.log("  Share it with anyone. Keep this process running.");
    console.log("  Press Ctrl+C to stop the tunnel.");
    console.log("──────────────────────────────────────────────────────────");
    console.log("");
    return;
  }
  console.log(`[cloudflared] ${text}`);
}

function pipeLines(stream) {
  let buf = "";
  stream.on("data", (chunk) => {
    buf += chunk.toString();
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) handleLine(line);
  });
  stream.on("end", () => {
    if (buf) handleLine(buf);
  });
}
pipeLines(child.stdout);
pipeLines(child.stderr);

child.on("error", (err) => {
  console.error(`[tunnel] failed to start cloudflared: ${err.message}`);
  process.exit(1);
});
child.on("exit", (code) => {
  if (!urlShown && !TOKEN) console.error("[tunnel] cloudflared exited before a public URL was printed.");
  process.exit(code ?? 0);
});

const stop = () => {
  if (!child.killed) child.kill("SIGTERM");
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
