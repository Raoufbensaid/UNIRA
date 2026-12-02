import type { Metadata } from 'next';
import { Suspense } from 'react';
import { WorkspaceView } from '@/components/workspace';

export const metadata: Metadata = { title: 'Espace de travail' };
export default function Page() { return <Suspense><WorkspaceView /></Suspense>; }
