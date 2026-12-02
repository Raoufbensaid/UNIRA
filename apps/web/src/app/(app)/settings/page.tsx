import type { Metadata } from 'next';
import { ProfileSettings } from '@/components/settings';

export const metadata: Metadata = { title: 'Profil' };
export default function Page() { return <ProfileSettings />; }
