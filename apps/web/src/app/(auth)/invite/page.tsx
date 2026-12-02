import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InviteView } from '@/components/auth-forms';

export const metadata: Metadata = { title: 'Invitation' };
export default function Page() { return <Suspense><InviteView /></Suspense>; }
