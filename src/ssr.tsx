// TanStack Start — server entry point.
//
// The Nitro/h3 server (dev: Vite's dev server, prod: the .output build) calls
// this handler for every request. It renders the matched route to a streamed
// HTML document via defaultStreamHandler.
//
// Note: in this Start version (1.168+) the router factory (src/router.tsx) and
// the route manifest are wired up automatically by the Vite plugin — the
// createStartHandler options object (createRouter/getRouterManifest) is gone,
// so the handler is passed directly.
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";

export default createStartHandler(defaultStreamHandler);
