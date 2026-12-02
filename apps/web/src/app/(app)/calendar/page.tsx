import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CalendarView } from '@/components/calendar';

export const metadata: Metadata = { title: 'Calendrier' };
export default function Page() { return <Suspense><CalendarView /></Suspense>; }
