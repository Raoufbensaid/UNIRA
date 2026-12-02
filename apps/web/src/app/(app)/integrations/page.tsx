import type { Metadata } from 'next';
import { Suspense } from 'react';
import { IntegrationsView } from '@/components/integrations';

export const metadata: Metadata = { title: 'Intégrations' };
export default function Page() { return <Suspense><IntegrationsView /></Suspense>; }
