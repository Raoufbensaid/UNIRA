import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AutomationsView } from '@/components/automations';

export const metadata: Metadata = { title: 'Automatisations' };
export default function Page() { return <Suspense><AutomationsView /></Suspense>; }
