import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';
import { SLOGAN, themes } from '@unira/brand';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Providers } from '@/components/providers';

export const metadata: Metadata = { title: { default: 'UNIRA', template: '%s – UNIRA' }, description: SLOGAN, robots: { index: false } };
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: themes.light.canvas }, { media: '(prefers-color-scheme: dark)', color: themes.dark.canvas }], viewportFit: 'cover' };
// Appliqué avant le premier affichage pour éviter un éclair de thème.
const theme = `try{var t=localStorage.getItem('unira-theme');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.dataset.theme='dark'}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="fr" suppressHydrationWarning>
      <head><script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
