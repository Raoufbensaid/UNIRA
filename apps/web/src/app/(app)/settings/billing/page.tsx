import type { Metadata } from 'next';
import { BillingSettings } from '@/components/settings';

export const metadata: Metadata = { title: 'Facturation' };
export default function Page() { return <BillingSettings />; }
