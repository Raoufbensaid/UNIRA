import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TeamView } from '@/components/team';

export const metadata: Metadata = { title: 'Équipe' };
export default function Page() { return <Suspense><TeamView /></Suspense>; }
