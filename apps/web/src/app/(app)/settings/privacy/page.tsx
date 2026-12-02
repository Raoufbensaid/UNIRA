import type { Metadata } from 'next';
import { PrivacySettings } from '@/components/settings';

export const metadata: Metadata = { title: 'Confidentialité' };
export default function Page() { return <PrivacySettings />; }
