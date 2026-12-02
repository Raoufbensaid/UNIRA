'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@unira/client';
import { UiProvider } from '@unira/ui';
import { useState, type ReactNode } from 'react';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } } }));
  return <QueryClientProvider client={client}><UiProvider>{children}</UiProvider></QueryClientProvider>;
}
