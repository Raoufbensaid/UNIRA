import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ChatView } from '@/components/chat';

export const metadata: Metadata = { title: 'Messagerie' };
export default function Page() { return <Suspense><ChatView /></Suspense>; }
