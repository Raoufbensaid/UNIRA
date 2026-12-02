import { addDays, fmt, mondayOf, startOfDay, today, wallOf, type CalEvent } from '@unira/client';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, SectionList, View } from 'react-native';
import { HeaderAction, icons } from '@/components/header-action';
import { Empty, Failure, Icon, Row, Skeleton, Text, refresher, useTheme } from '@/components/ui';
import { useGet, useSession } from '@/lib/api';
import { tap } from '@/lib/feedback';

export default function Agenda() {
  const t = useTheme(), { tz } = useSession(), now = today(tz), [day, setDay] = useState(now), monday = mondayOf(day), week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  // Deux semaines à partir du jour choisi.
  const q = useGet<CalEvent[]>('/calendar', { from: startOfDay(day, tz).toISOString(), to: startOfDay(addDays(day, 14), tz).toISOString() });
  const groups = new Map<string, CalEvent[]>();
  for (const e of q.data ?? []) { const d = wallOf(e.startsAt, e.allDay ? 'UTC' : tz).day, k = d < day ? day : d; groups.set(k, [...(groups.get(k) ?? []), e]); }
  return (
    <SectionList contentInsetAdjustmentBehavior="automatic" refreshControl={refresher(q)} stickySectionHeadersEnabled={false} contentContainerStyle={{ paddingBottom: 40 }}
      sections={[...groups].sort().map(([d, data]) => ({ d, data }))} keyExtractor={(e) => e.id}
      ListHeaderComponent={<View style={{ paddingHorizontal: 8, paddingBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><HeaderAction label="Semaine précédente" icon={icons.back} onPress={() => setDay(addDays(day, -7))} /><Text kind="row" weight={500} accessibilityRole="button" onPress={() => setDay(now)}>{fmt(`${day}T12:00:00Z`, { month: 'long', year: 'numeric' }, 'UTC')}</Text><HeaderAction label="Semaine suivante" icon={icons.next} onPress={() => setDay(addDays(day, 7))} /></View>
        <View style={{ flexDirection: 'row' }}>{week.map((d) => <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: d === day }} accessibilityLabel={fmt(`${d}T12:00:00Z`, { dateStyle: 'full' }, 'UTC')} onPress={() => { tap(); setDay(d); }} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 6 }}><Text kind="small" tone="muted">{fmt(`${d}T12:00:00Z`, { weekday: 'narrow' }, 'UTC')}</Text><View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: d === day ? t.inverse : 'transparent', borderWidth: d === now && d !== day ? 1 : 0, borderColor: t.accent }}><Text kind="row" style={{ color: d === day ? t.inverseText : t.text, fontVariant: ['tabular-nums'] }}>{String(Number(d.slice(8)))}</Text></View></Pressable>)}</View>
      </View>}
      ListEmptyComponent={q.error && !q.data ? <Failure error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <Skeleton /> : <Empty title="Aucun événement">Rien de prévu dans les deux semaines à venir.</Empty>}
      renderSectionHeader={({ section }) => <View style={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 }}><Text kind="heading" accessibilityRole="header">{section.d === now ? 'Aujourd’hui' : fmt(`${section.d}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' }, 'UTC')}</Text></View>}
      renderItem={({ item: e }) => <Row title={e.title} bold sub={e.location || e.integration.accountLabel} right={e.conflict ? <Icon name={icons.warn} size={16} tone="warning" /> : null} accessibilityHint={e.conflict ? 'En conflit avec un autre événement' : undefined} left={<View style={{ width: 52 }}><Text kind="mono">{e.allDay ? 'Journée' : fmt(e.startsAt, { hour: '2-digit', minute: '2-digit' }, tz)}</Text>{e.allDay ? null : <Text kind="mono" tone="faint">{fmt(e.endsAt, { hour: '2-digit', minute: '2-digit' }, tz)}</Text>}</View>} onPress={() => router.push(`/meeting/${e.id}`)} />} />
  );
}
