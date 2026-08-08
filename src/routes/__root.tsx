// Root route — the HTML document shell + the app's provider tree.
//
// With TanStack Start there is no static index.html: this layout IS the html
// document. head() renders real <meta>/<link>/<script> tags into <head> (so the
// SEO/OG/Twitter meta tags and the JSON-LD block are present in the SSR HTML
// for crawlers — this is what makes the app SEO-friendly), and the inline
// theme script applies the visitor's saved theme before first paint to avoid a
// dark-mode flash of white.
//
// Providers live here: the shared TanStack Query client and AppShell (which
// owns TooltipProvider + AppProvider + ErrorBoundary + the keyboard-inset
// behavior). Pages render through AppShell's <Outlet />.
import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import AppShell from "../components/AppShell";
import { queryClient } from "../lib/query";

// Inline script: apply the saved theme (and only the theme) pre-hydration.
// The font CSS vars + on-demand stylesheets are handled by initTheme() in
// src/client.tsx — this just stops the SSR markup from flashing light.
const THEME_SCRIPT = `try{var p=JSON.parse(localStorage.getItem("sypher_prefs")||"{}");var t=p.theme||"ember";document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="ember";}`;

const SCHEMA = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Sypher",
  url: "https://sypher.app/",
  applicationCategory: "CommunicationApplication",
  operatingSystem: "Any",
  description: "Anonymous real-time text & voice chat with public rooms and invite links.",
});

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content",
      },
      { name: "theme-color", content: "#161117" },
      { title: "Sypher — anonymous voice & text rooms" },
      {
        name: "description",
        content:
          "Sypher is anonymous real-time chat. Join rooms by invite or browse the public directory, send text, emoji, GIFs, images, files and voice notes, and talk live in anonymous voice rooms. No email, no phone — just a name (or none).",
      },
      {
        name: "keywords",
        content: "anonymous chat, voice chat, public rooms, invite link, realtime, no signup, sypher",
      },
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Sypher" },
      { property: "og:title", content: "Sypher — anonymous voice & text rooms" },
      {
        property: "og:description",
        content:
          "Real-time chat, anonymous by default. Emoji, GIFs, files, voice notes and live voice rooms. No email, no phone.",
      },
      { property: "og:url", content: "https://sypher.app/" },
      { property: "og:image", content: "https://sypher.app/og.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Sypher — anonymous voice & text rooms" },
      {
        name: "twitter:description",
        content: "Real-time chat, anonymous by default. Emoji, GIFs, files, voice notes and live voice rooms.",
      },
      { name: "twitter:image", content: "https://sypher.app/og.png" },
    ],
    links: [
      { rel: "canonical", href: "https://sypher.app/" },
      {
        rel: "icon",
        href: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23f97316'/%3E%3Cpath d='M14 16h36l-4.5 30.5-13.5 4-13.5-4z' fill='none' stroke='%23161117' stroke-width='5' stroke-linejoin='round'/%3E%3Ctext x='32' y='46' font-family='Arial, sans-serif' font-size='30' font-weight='800' text-anchor='middle' fill='%23161117'%3ES%3C/text%3E%3C/svg%3E",
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap",
      },
    ],
    scripts: [{ children: THEME_SCRIPT }, { type: "application/ld+json", children: SCHEMA }],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <QueryClientProvider client={queryClient}>
        <AppShell />
      </QueryClientProvider>
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
