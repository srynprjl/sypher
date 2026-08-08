// The app-wide TanStack Query client.
// - staleTime 30s: chat data only refetches when it's actually stale, so
//   switching servers/channels is instant and realtime events own the fresh
//   copy (see hooks.ts cache helpers + the ws wiring in ChatPage).
// - retry 1: a dead backend surfaces one error fast instead of three slow ones.
// - refetchOnWindowFocus off: avoids surprise round-trips; the ws socket and
//   health poll drive freshness.
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
