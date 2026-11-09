// One QueryClient for the whole app; the provider in app/_layout.tsx uses
// this instance. Import it for cache calls outside components.
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Don't retry client errors (404 missing post, 401, 403) — only network/server failures.
      retry: (count, err) => !/\((4\d\d)\)|not found|unavailable|not your|invalid/i.test((err as Error)?.message ?? "") && count < 2,
    },
  },
});
