// TanStack Start — router factory.
//
// The route tree lives in src/routes/ (file-based) and is compiled into
// src/routeTree.gen.ts by the Start Vite plugin (regenerated on every dev/build
// run). getRouter() is called once on the client (src/client.tsx) and once per
// request on the server (src/ssr.tsx) — the SSR server entry (createStartHandler)
// looks for this exact export name.
//
// Routes:
//   /            chat home (sidebar + last server)
//   /s/:id       invite link — opens that server (join info screen if new)
//   /c/:slug     custom invite link — same flow via the server's slug
//   /admin       admin console (role-gated server-side)
//   /docs        developer documentation site
//   /settings    theme + font preferences
//   *            anything else → the chat home
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: false, // a chat app shouldn't prefetch on hover
  });
}

// Register the router type so useParams/useNavigate/Link are fully typed
// against the generated tree app-wide.
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
