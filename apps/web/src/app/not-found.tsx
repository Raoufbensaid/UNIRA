import Link from 'next/link';
export default function NotFound() {
  return <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-3 px-6"><h1 className="u-title text-2xl">Page introuvable</h1><p className="text-muted">Cette adresse ne correspond à aucune page d’UNIRA.</p><Link href="/dashboard" className="underline underline-offset-4">Revenir au tableau de bord</Link></main>;
}
