// One QueryClient for the whole app; the provider in app/_layout.tsx uses
// this instance. Import it for cache calls outside components.
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Never retry client errors (401/403/404…) — only network/server failures.
      retry: (count, err) => {
        const status = (err as Error & { status?: number })?.status;
        return !(status && status >= 400 && status < 500) && count < 2;
      },
    },
  },
});
