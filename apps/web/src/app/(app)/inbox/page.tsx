import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InboxView } from '@/components/inbox';

export const metadata: Metadata = { title: 'Boîte unifiée' };
export default function Page() { return <Suspense><InboxView /></Suspense>; }
