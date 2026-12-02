import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MailView } from '@/components/mail';

export const metadata: Metadata = { title: 'E-mail' };
export default function Page() { return <Suspense><MailView /></Suspense>; }
