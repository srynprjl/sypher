// The app-wide TanStack Query client.
// - staleTime 30s: chat data only refetches when it's actually stale, so
//   switching servers/channels is instant and realtime events own the fresh
//   copy (see hooks.ts cache helpers + the ws wiring in ChatPage).
// - retry 1: a dead backend surfaces one error fast instead of three slow ones.
// - refetchOnWindowFocus off: avoids surprise round-trips; the ws socket and
//   health poll drive freshness.
import { QueryClient } from "@tanstack/react-query";

// Stage-2 note (TanStack Start): while no server-side data fetching exists yet,
// the singleton below is safe to share across SSR requests (queries stay
// pending during render). Once server functions prefetch data, replace this
// with a per-request getQueryClient() factory so caches never bleed between
// visitors.

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
