import { Suspense, type ReactNode } from 'react';
import { SettingsFrame } from '@/components/settings';

export default function Layout({ children }: { children: ReactNode }) { return <SettingsFrame><Suspense>{children}</Suspense></SettingsFrame>; }
