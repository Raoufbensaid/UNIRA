import { NativeTabs } from 'expo-router/native-tabs';
import { useTheme } from '@/components/ui';
import { useGet } from '@/lib/api';

export default function Tabs() {
  const t = useTheme(), unread = useGet<{ counts: { unread: number } }>('/inbox', { limit: 1 }).data?.counts.unread ?? 0;
  return (
    <NativeTabs tintColor={t.accentText} backgroundColor={t.surface} indicatorColor={t.accentSoft} iconColor={t.muted} labelStyle={{ fontFamily: 'Inter_500Medium', color: t.muted }}>
      <NativeTabs.Trigger name="(home)"><NativeTabs.Trigger.Icon sf="square.grid.2x2" md="dashboard" /><NativeTabs.Trigger.Label>Accueil</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox"><NativeTabs.Trigger.Icon sf="tray" md="inbox" /><NativeTabs.Trigger.Label>Boîte</NativeTabs.Trigger.Label>{unread ? <NativeTabs.Trigger.Badge>{unread > 99 ? '99+' : String(unread)}</NativeTabs.Trigger.Badge> : null}</NativeTabs.Trigger>
      <NativeTabs.Trigger name="calendar"><NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" /><NativeTabs.Trigger.Label>Agenda</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="assistant"><NativeTabs.Trigger.Icon sf="sparkles" md="auto_awesome" /><NativeTabs.Trigger.Label>Assistant</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile"><NativeTabs.Trigger.Icon sf="person" md="person" /><NativeTabs.Trigger.Label>Profil</NativeTabs.Trigger.Label></NativeTabs.Trigger>
    </NativeTabs>
  );
}
