// One command: start the whole dev stack, then open a Cloudflare Tunnel.
//
//   bun run share      (or: make share)
//
// Starts `bun run dev` (Vite SSR on :3000 + Express API on :3001), waits until
// the UI answers on TUNNEL_PORT (default 3000), then starts the tunnel and
// prints the public https://<random>.trycloudflare.com URL.
// Ctrl+C stops both the tunnel and the app.
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import dotenv from "dotenv";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(ROOT, ".env") });
dotenv.config({ path: join(ROOT, ".env.local"), override: true });

const PORT = Number(process.env.TUNNEL_PORT || process.env.PORT) || 3000;

function waitForPort(port, timeoutMs = 120000) {
  const start = Date.now();
  return new Promise((resolve) => {
    const attempt = () => {
      const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 1500 }, (res) => {
        res.resume();
        resolve(true);
      });
      req.on("timeout", () => {
        req.destroy();
        retry();
      });
      req.on("error", retry);
    };
    const retry = () => {
      if (Date.now() - start > timeoutMs) resolve(false);
      else setTimeout(attempt, 500);
    };
    attempt();
  });
}

const hasBun = spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0;
const devCmd = hasBun ? "bun" : "npm";

console.log(`[share] starting app (${devCmd} run dev) ...`);
const dev = spawn(devCmd, ["run", "dev"], {
  cwd: ROOT,
  stdio: "inherit",
  shell: process.platform === "win32",
});

let tunnel = null;
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  if (tunnel && !tunnel.killed) tunnel.kill("SIGTERM");
  if (!dev.killed) dev.kill("SIGTERM");
  setTimeout(() => process.exit(code ?? 0), 700);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

dev.on("error", (err) => {
  console.error(`[share] could not start app: ${err.message}`);
  stop(1);
});
dev.on("exit", (code) => {
  if (!stopping) {
    console.error("[share] app stopped.");
    stop(code ?? 0);
  }
});

const up = await waitForPort(PORT);
if (stopping) {
  // interrupted while the app was booting
} else if (!up) {
  console.error(`[share] app did not answer on port ${PORT} in time.`);
  stop(1);
} else {
  console.log(`[share] app is up on http://127.0.0.1:${PORT} — opening Cloudflare tunnel ...`);
  tunnel = spawn(process.execPath, [join(ROOT, "scripts", "tunnel.mjs")], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
  });
  tunnel.on("error", (err) => {
    console.error(`[share] tunnel failed to start: ${err.message}`);
    stop(1);
  });
  tunnel.on("exit", (code) => {
    if (!stopping) {
      console.error("[share] tunnel stopped.");
      stop(code ?? 0);
    }
  });
}
