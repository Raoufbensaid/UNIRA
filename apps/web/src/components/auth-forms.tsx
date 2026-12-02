'use client';
import { Button, Field, Input, Loader, Notice } from '@unira/ui';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, rememberOrg, useMe } from '@/lib/api';

const Title = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => <header className="mb-8"><h1 className="u-title text-3xl">{children}</h1>{sub ? <p className="mt-2 text-muted">{sub}</p> : null}</header>;
const link = 'font-medium underline decoration-line-strong underline-offset-4 hover:decoration-current';
/** Chemin interne uniquement : pas de redirection ouverte. */
const inner = (p: string | null) => (p && /^\/(?![/\\])/.test(p) ? p : '/dashboard');
/** Les jetons voyagent dans le fragment : ils n'atteignent ni serveur ni journal. */
function useFragment(strip = true) {
  const [token, set] = useState<string | null>(null);
  useEffect(() => {
    set(location.hash.slice(1));
    if (location.hash && strip) history.replaceState(null, '', location.pathname + location.search);
    // Un lien collé dans un onglet déjà ouvert ne change que le fragment.
    const again = (e: HashChangeEvent) => { const t = new URL(e.newURL).hash.slice(1); if (t) set(t); };
    addEventListener('hashchange', again);
    return () => removeEventListener('hashchange', again);
  }, [strip]);
  return token;
}
function useForm(run: (data: Record<string, string>) => Promise<void>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  return {
    busy, error, setError,
    onSubmit: async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setBusy(true); setError(null);
      try { await run(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
    },
  };
}
const Email = ({ value }: { value?: string }) => <Field label="Adresse e-mail">{(p) => <Input {...p} name="email" type="email" autoComplete="email" spellCheck={false} required defaultValue={value} />}</Field>;
const NewPassword = () => <Field label="Mot de passe" hint="10 caractères minimum">{(p) => <Input {...p} name="password" type="password" autoComplete="new-password" minLength={10} required />}</Field>;
const Err = ({ children }: { children: string | null }) => (children ? <Notice tone="bad">{children}</Notice> : null);

const INVITE = 'unira-invite';
async function acceptPending() {
  const token = sessionStorage.getItem(INVITE);
  if (!token) return;
  sessionStorage.removeItem(INVITE);
  rememberOrg((await api<{ organizationId: string }>('/org/invitations/accept', { body: { token } })).organizationId);
}

export function LoginForm() {
  const next = useSearchParams().get('next');
  const f = useForm(async (d) => { await api('/auth/login', { body: d }); await acceptPending(); location.assign(inner(next) + location.hash); });
  return (
    <form onSubmit={f.onSubmit} className="grid gap-5">
      <Title sub="Retrouvez vos messages, réunions et documents.">Connexion</Title>
      <Email />
      <Field label="Mot de passe">{(p) => <Input {...p} name="password" type="password" autoComplete="current-password" required />}</Field>
      <Err>{f.error}</Err>
      <Button type="submit" variant="primary" busy={f.busy}>Se connecter</Button>
      <p className="flex justify-between text-sm text-muted"><Link className={link} href="/register">Créer un compte</Link><Link className={link} href="/forgot">Mot de passe oublié</Link></p>
    </form>
  );
}
export function RegisterForm() {
  const [invited, setInvited] = useState(false);
  useEffect(() => setInvited(!!sessionStorage.getItem(INVITE)), []);
  const f = useForm(async ({ organizationName, ...d }) => {
    const invitation = sessionStorage.getItem(INVITE) ?? undefined;
    await api('/auth/register', { body: { ...d, invitation, ...(organizationName ? { organizationName } : {}) } });
    // Même réponse si l'adresse existe déjà : seule la connexion le dira.
    await api('/auth/login', { body: { email: d.email, password: d.password } }).catch(() => { throw new Error('Consultez vos e-mails pour continuer.'); });
    if (invitation) await acceptPending();
    location.assign(invitation ? '/dashboard' : '/verify');
  });
  return (
    <form onSubmit={f.onSubmit} className="grid gap-5">
      <Title sub={invited ? 'Créez votre compte pour rejoindre votre équipe.' : 'Un seul endroit pour vos outils de travail.'}>Créer un compte</Title>
      <Field label="Nom">{(p) => <Input {...p} name="name" autoComplete="name" required maxLength={100} />}</Field>
      <Email />
      {invited ? null : <Field label="Organisation" hint="Facultatif">{(p) => <Input {...p} name="organizationName" autoComplete="organization" maxLength={100} />}</Field>}
      <NewPassword />
      <Err>{f.error}</Err>
      <Button type="submit" variant="primary" busy={f.busy}>Créer le compte</Button>
      <p className="text-sm text-muted">Déjà inscrit ? <Link className={link} href="/login">Se connecter</Link></p>
    </form>
  );
}
export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const f = useForm(async (d) => { await api('/auth/forgot', { body: d }); setSent(true); });
  if (sent) return <><Title sub="Si un compte existe pour cette adresse, un lien valable une heure vient de partir.">Consultez vos e-mails</Title><Link className={link} href="/login">Revenir à la connexion</Link></>;
  return <form onSubmit={f.onSubmit} className="grid gap-5"><Title sub="Nous vous enverrons un lien pour en choisir un autre.">Mot de passe oublié</Title><Email /><Err>{f.error}</Err><Button type="submit" variant="primary" busy={f.busy}>Envoyer le lien</Button><Link className={`${link} text-sm`} href="/login">Revenir à la connexion</Link></form>;
}
export function ResetForm() {
  const token = useFragment(), router = useRouter();
  const f = useForm(async (d) => { await api('/auth/reset', { body: { token, password: d.password } }); router.push('/login'); });
  if (token === '') return <><Title sub="Ouvrez le lien reçu par e-mail, ou demandez-en un nouveau.">Lien incomplet</Title><Link className={link} href="/forgot">Demander un lien</Link></>;
  return <form onSubmit={f.onSubmit} className="grid gap-5"><Title sub="Vos autres sessions seront fermées.">Nouveau mot de passe</Title><NewPassword /><Err>{f.error}</Err><Button type="submit" variant="primary" busy={f.busy}>Enregistrer le mot de passe</Button></form>;
}
export function VerifyView() {
  // Gardé dans l'adresse : sans session, il doit survivre au passage par la connexion.
  const token = useFragment(false), me = useMe(), once = useRef('');
  const [error, setError] = useState<string | null>(null), [sent, setSent] = useState(false);
  useEffect(() => {
    if (!token || once.current === token) return;
    once.current = token; setError(null);
    api('/auth/verify', { body: { token } }).then(() => location.assign('/dashboard'), (e: Error) => { history.replaceState(null, '', '/verify'); setError(e.message); });
  }, [token]);
  useEffect(() => { if (me.data?.verified) location.assign('/dashboard'); }, [me.data?.verified]);
  if (token === null || (token && !error)) return <Loader className="size-10" label="Vérification" />;
  return (
    <div className="grid gap-5">
      <Title sub={me.data ? <>Ouvrez le lien envoyé à <strong className="font-medium text-text">{me.data.email}</strong>, sur cet appareil.</> : null}>Confirmez votre adresse</Title>
      <Err>{error}</Err>
      {sent ? <Notice>Un nouveau lien vient de partir.</Notice> : null}
      <div className="flex gap-3">
        <Button variant="primary" onClick={() => api('/auth/resend', { body: {} }).then(() => { setSent(true); setError(null); }, (e: Error) => setError(e.message))}>Renvoyer le lien</Button>
        <Button variant="ghost" onClick={() => api('/auth/logout', { body: {} }).finally(() => location.assign('/login'))}>Changer de compte</Button>
      </div>
    </div>
  );
}
export function InviteView() {
  const token = useFragment(), [state, setState] = useState<'wait' | 'choose' | 'done'>('wait'), [error, setError] = useState<string | null>(null), [email, setEmail] = useState<string>();
  useEffect(() => {
    if (token === null) return;
    if (!token) { setError('Ce lien est incomplet. Ouvrez celui reçu par e-mail.'); return; }
    sessionStorage.setItem(INVITE, token);
    fetch('/api/auth/me').then(async (r) => { if (r.ok) setEmail(((await r.json()) as { email: string }).email); setState('choose'); });
  }, [token]);
  return (
    <div className="grid gap-5">
      <Title sub="Rejoignez l’organisation de votre équipe sur UNIRA.">Invitation</Title>
      <Err>{error}</Err>
      {state === 'choose' && email ? <Button variant="primary" onClick={() => acceptPending().then(() => location.assign('/dashboard'), (e: Error) => setError(e.message))}>Rejoindre avec {email}</Button> : null}
      {state === 'choose' && !email ? <div className="flex gap-3"><Link className={link} href="/register">Créer un compte</Link><Link className={link} href="/login">J’ai déjà un compte</Link></div> : null}
      {state === 'wait' && !error ? <Loader className="size-8" /> : null}
    </div>
  );
}
