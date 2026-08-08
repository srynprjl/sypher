// TanStack Router — the app's route tree (code-based; no vite plugin needed).
//
// Routes:
//   /            chat home (sidebar + last server)
//   /s/:id       invite link — opens that server (join info screen if new)
//   /c/:slug     custom invite link — same flow via the server's slug
//   /pay         membership checkout
//   /admin       admin console (role-gated server-side)
//   /docs        developer documentation site
//   /settings    theme + font preferences
//   *            anything else → the chat home
//
// The root route renders <AppShell /> (providers + layout + promo bar) and the
// pages render through <Outlet />. SEO note: this is a client-side SPA — every
// path returns index.html from the server (see server/index.mjs) and TanStack
// Router hydrates the view; /s/:id invite links are shareable because the SPA
// reads the :id param client-side.
import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import AppShell from "./components/AppShell";
import ChatPage from "./pages/ChatPage";
import PayPage from "./pages/PayPage";
import AdminPage from "./pages/AdminPage";
import DocsPage from "./pages/DocsPage";
import SettingsPage from "./pages/SettingsPage";

const rootRoute = createRootRoute({ component: AppShell });

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: ChatPage });
const inviteRoute = createRoute({ getParentRoute: () => rootRoute, path: "/s/$id", component: ChatPage });
// Custom invite links — /c/<slug> (e.g. /c/alice-hideout).
const customInviteRoute = createRoute({ getParentRoute: () => rootRoute, path: "/c/$slug", component: ChatPage });
const payRoute = createRoute({ getParentRoute: () => rootRoute, path: "/pay", component: PayPage });
const adminRoute = createRoute({ getParentRoute: () => rootRoute, path: "/admin", component: AdminPage });
const docsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/docs", component: DocsPage });
const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/settings", component: SettingsPage });
const catchAllRoute = createRoute({ getParentRoute: () => rootRoute, path: "*", component: ChatPage });

const routeTree = rootRoute.addChildren([
  indexRoute,
  inviteRoute,
  customInviteRoute,
  payRoute,
  adminRoute,
  docsRoute,
  settingsRoute,
  catchAllRoute,
]);

export const router = createRouter({
  routeTree,
  scrollRestoration: true,
  defaultPreload: false,
});

// Exporting the tree types gives strongly-typed useParams/useNavigate everywhere.
export type Router = typeof router;
