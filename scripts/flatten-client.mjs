// Post-build step: flatten the TanStack Start client output into dist/ root.
//
// The Start build emits the client into dist/client/ and the SSR server into
// dist/server/. The legacy Express production server (npm start) serves the
// built frontend from dist/ with an SPA fallback to dist/index.html — exactly
// the layout of the pre-migration build. This script makes the Start build fit
// that contract:
//   1. replaces dist/assets with dist/client/assets
//   2. copies robots.txt / sitemap.xml to the dist root
//   3. writes dist/index.html (a static shell with the full SEO head + the
//      hashed entry assets) so the app hydrates client-side via Express
//
// Stage 2 (Nitro port) replaces this: the SSR server will render the HTML and
// serve its own assets, so this script can be deleted.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const clientDir = join(root, "dist", "client");
const distDir = join(root, "dist");
if (!existsSync(join(clientDir, "assets"))) {
  console.log("[flatten-client] no dist/client/assets — skipping (client-only build?).");
  process.exit(0);
}

// 1. assets
const srcAssets = join(clientDir, "assets");
const dstAssets = join(distDir, "assets");
rmSync(dstAssets, { recursive: true, force: true });
mkdirSync(dstAssets, { recursive: true });
for (const f of readdirSync(srcAssets)) copyFileSync(join(srcAssets, f), join(dstAssets, f));

// 2. robots.txt + sitemap.xml (Start generates these for SEO)
for (const f of ["robots.txt", "sitemap.xml"]) {
  if (existsSync(join(clientDir, f))) copyFileSync(join(clientDir, f), join(distDir, f));
}

// 3. index.html — static shell. Mirrors the head in src/routes/__root.tsx.
const css = readdirSync(dstAssets).find((f) => f.endsWith(".css") && f.startsWith("index-")) || "";
const js = readdirSync(dstAssets).find((f) => f.endsWith(".js") && f.startsWith("index-")) || "";
if (!js) {
  console.error("[flatten-client] no index-*.js entry found in dist/assets — aborting.");
  process.exit(1);
}

const themeScript =
  'try{var p=JSON.parse(localStorage.getItem("sypher_prefs")||"{}");var t=p.theme||"ember";document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="ember";}';

const html = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content" />
    <meta name="theme-color" content="#161117" />
    <title>Sypher — anonymous voice &amp; text rooms</title>
    <meta name="description" content="Sypher is anonymous real-time chat. Join rooms by invite or browse the public directory, send text, emoji, GIFs, images, files and voice notes, and talk live in anonymous voice rooms. No email, no phone — just a name (or none)." />
    <meta name="keywords" content="anonymous chat, voice chat, public rooms, invite link, realtime, no signup, sypher" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="https://sypher.app/" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Sypher" />
    <meta property="og:title" content="Sypher — anonymous voice &amp; text rooms" />
    <meta property="og:description" content="Real-time chat, anonymous by default. Emoji, GIFs, files, voice notes and live voice rooms. No email, no phone." />
    <meta property="og:url" content="https://sypher.app/" />
    <meta property="og:image" content="https://sypher.app/og.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Sypher — anonymous voice &amp; text rooms" />
    <meta name="twitter:description" content="Real-time chat, anonymous by default. Emoji, GIFs, files, voice notes and live voice rooms." />
    <meta name="twitter:image" content="https://sypher.app/og.png" />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23f97316'/%3E%3Cpath d='M14 16h36l-4.5 30.5-13.5 4-13.5-4z' fill='none' stroke='%23161117' stroke-width='5' stroke-linejoin='round'/%3E%3Ctext x='32' y='46' font-family='Arial, sans-serif' font-size='30' font-weight='800' text-anchor='middle' fill='%23161117'%3ES%3C/text%3E%3C/svg%3E" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <script>${themeScript}</script>
    ${css ? `<link rel="stylesheet" href="/assets/${css}" />` : ""}
  </head>
  <body>
    <div id="root"></div>
    <script type="module" crossorigin src="/assets/${js}"></script>
  </body>
</html>
`;
writeFileSync(join(distDir, "index.html"), html);
console.log(`[flatten-client] dist/ ready — assets + index.html (${js}${css ? ", " + css : ""}).`);
