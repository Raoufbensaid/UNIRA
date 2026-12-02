import type { Metadata } from 'next';
import { SecuritySettings } from '@/components/settings';

export const metadata: Metadata = { title: 'Sécurité' };
export default function Page() { return <SecuritySettings />; }
