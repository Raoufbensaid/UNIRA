import { SLOGAN } from '@unira/brand';
import { Logo, Mark } from '@unira/ui';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ProviderIcon } from '@/components/provider-icon';

const description = 'E-mails, messages, réunions, documents et tickets réunis au même endroit, avec un assistant qui cite ses sources.';
export const metadata: Metadata = { title: { absolute: 'UNIRA' }, description, robots: { index: true }, openGraph: { title: 'UNIRA', description, locale: 'fr_FR', type: 'website' } };

/** Ne décrire que ce qui existe, et tenir les états à jour avec packages/integrations et docs/DEVELOPMENT_STATUS.md. */
const features = [
  ['Une seule boîte de réception', 'Tout ce qui arrive de vos services, à lire, marquer important ou archiver.'],
  ['Un assistant qui cite ses sources', 'Il répond à partir de vos contenus et indique d’où vient chaque réponse. Il ne peut rien envoyer ni modifier.'],
  ['Une recherche dans tous vos contenus', 'Une expression, une personne, une période : les résultats viennent de toutes vos sources.'],
  ['Des automatisations sans code', 'Créer une tâche, prévenir ou préparer un dossier de lecture quand un élément arrive ou qu’une réunion approche.'],
] as const;
const sources = [
  { state: 'Essayé avec un vrai compte', items: [['gmail', 'Gmail'], ['google-calendar', 'Google Calendar (lecture)']] },
  { state: 'Développé, pas encore essayé avec un vrai compte', items: [['google-drive', 'Google Drive'], ['outlook', 'Outlook'], ['microsoft-calendar', 'Calendrier Microsoft'], ['slack', 'Slack'], ['notion', 'Notion'], ['github', 'GitHub'], ['gitlab', 'GitLab'], ['jira', 'Jira'], ['linear', 'Linear'], ['dropbox', 'Dropbox'], ['asana', 'Asana']] },
  { state: 'Pas encore développé', items: [['trello', 'Trello'], ['teams', 'Microsoft Teams'], ['figma', 'Figma'], ['discord', 'Discord']] },
] as const;
const wrap = 'mx-auto w-full max-w-6xl px-6 sm:px-10';

export default async function Home() {
  const siteOnly = !!process.env.SITE_ONLY;
  if (!siteOnly && (await cookies()).has('unira_session')) redirect('/dashboard');
  return (
    <>
      <header className="relative overflow-hidden bg-[#111318] text-[#F4F2ED]">
        {/* Le Noyau Optique sort du cadre, comme sur les pages de connexion. */}
        <Mark className="absolute top-1/2 -right-[5vw] hidden w-[min(50rem,50vw)] max-w-none -translate-y-1/2 lg:block" />
        <div className={`${wrap} relative flex min-h-[88dvh] flex-col py-8`}>
          <div className="flex items-center justify-between gap-4">
            <Logo className="h-9 w-auto" />
            {siteOnly ? null : <Link href="/login" className="u-tap rounded-lg bg-[#111318] px-4 py-2.5 text-sm font-medium hover:opacity-80">Se connecter</Link>}
          </div>
          <div className="my-auto max-w-xl py-16">
            <h1 className="u-title text-4xl leading-[1.08] sm:text-6xl">Tout votre travail, au même endroit.</h1>
            <p className="mt-6 max-w-md text-lg text-[#C9CAD1]">{description}</p>
            {siteOnly ? <p className="mt-8 max-w-md border-l-2 border-[#8582E9] pl-4">UNIRA est en développement. La création de compte n’est pas encore ouverte.</p>
              : <Link href="/register" className="u-tap mt-8 inline-flex h-12 items-center rounded-lg bg-[#F4F2ED] px-5 font-medium text-[#111318] hover:opacity-85">Créer un compte</Link>}
          </div>
          <p lang="en" className="text-sm text-[#A8AAB5]">{SLOGAN}</p>
        </div>
      </header>
      <main>
        <section className={`${wrap} grid gap-10 py-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:py-28`}>
          <h2 className="u-title text-3xl">Ce que fait UNIRA</h2>
          <dl className="divide-y divide-line">{features.map(([t, d]) => <div key={t} className="py-6 first:pt-0"><dt className="u-title text-xl">{t}</dt><dd className="mt-2 max-w-[60ch] text-muted">{d}</dd></div>)}</dl>
        </section>
        <section className="border-y border-line bg-surface">
          <div className={`${wrap} py-20 lg:py-28`}>
            <h2 className="u-title text-3xl">Les services, et où ils en sont</h2>
            <div className="mt-10 grid gap-10">{sources.map((g) => (
              <div key={g.state} className="grid gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-10"><h3 className="max-w-[28ch] text-muted">{g.state}</h3><ul className="flex flex-wrap gap-x-6 gap-y-4">{g.items.map(([id, name]) => <li key={id} className="flex items-center gap-2.5 text-sm font-medium"><ProviderIcon id={id} />{name}</li>)}</ul></div>))}</div>
          </div>
        </section>
        <section className={`${wrap} grid gap-10 py-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:py-28`}>
          <h2 className="u-title text-3xl">Vos contenus restent les vôtres</h2>
          <ul className="grid max-w-[60ch] gap-4 text-lg"><li>Vos connexions sont personnelles : un administrateur ne lit pas vos messages.</li><li>Les jetons d’accès à vos comptes sont chiffrés et restent sur le serveur.</li><li>L’assistant n’envoie des extraits au fournisseur d’IA qu’après votre accord.</li><li>Vous pouvez exporter vos données et supprimer votre compte.</li></ul>
        </section>
      </main>
      <footer className="border-t border-line"><div className={`${wrap} py-8 text-sm text-muted`}><Logo className="h-7 w-auto text-text" /><p className="mt-4">Les noms et logos des services cités appartiennent à leurs propriétaires. UNIRA n’est pas affilié à ces services.</p></div></footer>
    </>
  );
}
