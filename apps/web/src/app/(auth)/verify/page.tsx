import type { Metadata } from 'next';
import { Suspense } from 'react';
import { VerifyView } from '@/components/auth-forms';

export const metadata: Metadata = { title: 'Confirmez votre adresse' };
export default function Page() { return <Suspense><VerifyView /></Suspense>; }
