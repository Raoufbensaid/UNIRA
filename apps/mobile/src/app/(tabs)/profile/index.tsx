import { roleName } from '@unira/client';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { icons } from '@/components/header-action';
import { openMenu } from '@/components/menu';
import { Button, Icon, Row, Section, Text, useTheme } from '@/components/ui';
import { api, chooseOrg, pushToken, rememberPush, signOut, useAct, useSession, webUrl } from '@/lib/api';
import { toast } from '@/lib/feedback';
import { openUrl } from '@/lib/links';
import { enablePush } from '@/lib/push';

const themes = { system: 'Comme le téléphone', light: 'Clair', dark: 'Sombre' } as const;
export default function Profile() {
  const t = useTheme(), { me, org } = useSession(), [push, setPush] = useState(!!pushToken()), [busy, setBusy] = useState(false), p = me.preferences, next = <Icon name={icons.next} size={16} tone="faint" />;
  const save = useAct((b: object) => api('/auth/me', { method: 'PATCH', body: b }), { refresh: ['me', 'ai'] });
  const toggle = (value: boolean, change: (v: boolean) => void, label: string, off = save.isPending) => <Switch accessibilityLabel={label} value={value} disabled={off} onValueChange={change} thumbColor="#FFFFFF" trackColor={{ true: t.accent, false: t.lineStrong }} />;
  const setPhone = async (on: boolean) => {
    setBusy(true);
    try {
      if (on) await enablePush();
      else { const token = pushToken(); if (token) await api('/auth/push', { method: 'DELETE', body: { token } }); await rememberPush(null); }
      setPush(on);
    } catch (e) { toast((e as Error).message, true); }
    setBusy(false);
  };
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 48 }}>
      <View><Text kind="title">{me.name}</Text><Text kind="row" tone="muted" selectable>{me.email}</Text></View>
      <Section title="Organisation"><Row first title={org.name} sub={`${roleName[org.role]}, offre ${org.limits.name}`} right={me.organizations.length > 1 ? next : null} onPress={me.organizations.length > 1 ? () => openMenu('Changer d’organisation', me.organizations.map((o) => ({ title: o.name, run: () => void chooseOrg(o.id) }))) : undefined} /><Row title="Intégrations" right={next} onPress={() => router.push('/integrations')} /><Row title="Messagerie" right={next} onPress={() => router.push('/chat')} /><Row title="Tâches" right={next} onPress={() => router.push('/tasks')} /></Section>
      <Section title="Notifications"><Row first title="Sur ce téléphone" right={toggle(push, (v) => void setPhone(v), 'Notifications sur ce téléphone', busy)} /><Row title="Mentions" right={toggle(p.notifyMentions, (v) => save.mutate({ preferences: { ...p, notifyMentions: v } }), 'Mentions')} /><Row title="Éléments importants" right={toggle(p.notifyImportant, (v) => save.mutate({ preferences: { ...p, notifyImportant: v } }), 'Éléments importants')} /></Section>
      <Section title="Confidentialité et sécurité"><Row first title="Assistant" sub="L’autoriser à lire vos contenus" right={toggle(me.aiConsent, (v) => save.mutate({ aiConsent: v }), 'Autoriser l’assistant')} /><Row title="Appareils connectés" right={next} onPress={() => router.push('/sessions')} /><Row title="Exporter ou supprimer mes données" sub="Dans l’application web" right={next} onPress={() => openUrl(`${webUrl}/settings/privacy`)} /></Section>
      <Section title="Apparence"><Row first title="Thème" right={<Text kind="small" tone="muted">{themes[me.theme]}</Text>} onPress={() => openMenu('Thème', Object.entries(themes).map(([theme, title]) => ({ title, run: () => save.mutate({ theme }) })))} /></Section>
      <Button variant="danger" title="Se déconnecter" onPress={() => void signOut()} />
    </ScrollView>
  );
}
