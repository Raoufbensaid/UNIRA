import { ACCENT_BLADE, WORDMARK_STROKE, layouts, symbolPaths, themes, wordmarkPaths, type ThemeTokens } from '@unira/brand';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text as RNText, TextInput, View, useColorScheme, type PressableProps, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import Animated, { FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { G, Path } from 'react-native-svg';
import { tap, toasts } from '@/lib/feedback';

export const useTheme = (): ThemeTokens => (useColorScheme() === 'dark' ? themes.dark : themes.light);
const font = { 400: 'Inter_400Regular', 500: 'Inter_500Medium', 600: 'Inter_600SemiBold' } as const;
const sizes = { title: { fontSize: 24, lineHeight: 30, letterSpacing: -0.6 }, heading: { fontSize: 17, lineHeight: 23, letterSpacing: -0.4 }, body: { fontSize: 16, lineHeight: 24 }, row: { fontSize: 15, lineHeight: 21 }, small: { fontSize: 13, lineHeight: 18 }, mono: { fontSize: 12, lineHeight: 16 } } as const;
export function Text({ kind = 'body', weight, tone = 'text', style, ...p }: TextProps & { kind?: keyof typeof sizes; weight?: keyof typeof font; tone?: keyof ThemeTokens }) {
  const t = useTheme();
  return <RNText {...p} style={[sizes[kind], { color: t[tone], fontFamily: kind === 'mono' ? 'JetBrainsMono_400Regular' : font[weight ?? (kind === 'title' || kind === 'heading' ? 600 : 400)] }, style]} />;
}

export const Mark = ({ size = 40, color }: { size?: number; color?: string }) => { const t = useTheme(); return <Svg width={size} height={size} viewBox="0 0 120 120">{symbolPaths.map((d, i) => <Path key={d} d={d} fill={i === ACCENT_BLADE ? t.accent : color ?? t.text} />)}</Svg>; };
export function Logo({ height = 36 }: { height?: number }) {
  const t = useTheme(), l = layouts.horizontal;
  return <Svg accessible accessibilityLabel="UNIRA" height={height} width={(height * l.width) / l.height} viewBox={`0 0 ${l.width} ${l.height}`} fill="none">
    <G transform={`translate(${l.symbol.x}, ${l.symbol.y}) scale(${l.symbol.scale})`}>{symbolPaths.map((d, i) => <Path key={d} d={d} fill={i === ACCENT_BLADE ? t.accent : t.text} />)}</G>
    <G transform={`translate(${l.wordmark.x}, ${l.wordmark.y}) scale(${l.wordmark.scale})`}>{wordmarkPaths.map((d) => <Path key={d} d={d} stroke={t.text} strokeWidth={WORDMARK_STROKE} strokeLinecap="square" strokeLinejoin="miter" />)}</G>
  </Svg>;
}
export type IconName = SymbolViewProps['name'];
export const Icon = ({ name, size = 20, tone = 'muted' }: { name: IconName; size?: number; tone?: keyof ThemeTokens }) => { const t = useTheme(); return <SymbolView name={name} size={size} tintColor={t[tone]} />; };

export function Button({ title, onPress, variant = 'secondary', busy, disabled }: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger'; busy?: boolean; disabled?: boolean }) {
  const t = useTheme(), off = busy || disabled, fg = variant === 'primary' ? t.inverseText : variant === 'danger' ? t.danger : t.text;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, borderCurve: 'continuous', flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: variant === 'primary' ? t.inverse : t.surface, borderWidth: variant === 'primary' ? 0 : 1, borderColor: variant === 'danger' ? t.danger : t.lineStrong, opacity: off ? 0.5 : pressed ? 0.75 : 1 })}>
      {busy ? <ActivityIndicator color={fg} /> : null}<Text kind="row" weight={500} style={{ color: fg }}>{title}</Text>
    </Pressable>
  );
}
export function Field({ label, hint, ...p }: TextInputProps & { label: string; hint?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text kind="small" weight={500}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={t.faint} {...p} style={[{ minHeight: 48, borderRadius: 12, borderCurve: 'continuous', borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface, color: t.text, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: font[400] }, p.multiline ? { minHeight: 140, textAlignVertical: 'top' } : null, p.style]} />
      {hint ? <Text kind="small" tone="muted">{hint}</Text> : null}
    </View>
  );
}
export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  const t = useTheme();
  return <View style={{ gap: 8 }}>{title ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4, minHeight: 28 }}><Text kind="heading" accessibilityRole="header">{title}</Text>{action}</View> : null}<View style={{ backgroundColor: t.surface, borderRadius: 14, borderCurve: 'continuous', borderWidth: 1, borderColor: t.line, overflow: 'hidden' }}>{children}</View></View>;
}
/** Ligne de liste : titre, sous-titre, repère à gauche, donnée à droite. */
export function Row({ title, sub, left, right, bold, lines = 1, first, style, ...p }: Omit<PressableProps, 'children' | 'style'> & { title: string; sub?: string | null; left?: ReactNode; right?: ReactNode; bold?: boolean; lines?: number; first?: boolean; style?: ViewStyle }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole={p.onPress ? 'button' : undefined} disabled={!p.onPress && !p.onLongPress} {...p} style={({ pressed }) => [{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: t.line, backgroundColor: pressed ? t.hover : t.surface }, style]}>
      {left}<View style={{ flex: 1, gap: 1 }}><Text kind="row" weight={bold ? 600 : 400} numberOfLines={lines}>{title}</Text>{sub ? <Text kind="small" tone="muted" numberOfLines={lines}>{sub}</Text> : null}</View>{typeof right === 'string' ? <Text kind="mono" tone="faint">{right}</Text> : right}
    </Pressable>
  );
}
const marks: Record<string, string> = { gmail: 'Gm', 'google-calendar': 'GC', 'google-drive': 'Dr', outlook: 'Ou', 'microsoft-calendar': 'MC', slack: 'Sl', notion: 'No', github: 'GH', gitlab: 'GL', jira: 'Ji', linear: 'Li', dropbox: 'Db', asana: 'As', demo: 'Dé' };
export const Provider = ({ id }: { id: string }) => { const t = useTheme(); return <View importantForAccessibility="no" style={{ width: 34, height: 34, borderRadius: 9, borderCurve: 'continuous', borderWidth: 1, borderColor: t.line, backgroundColor: t.raised, alignItems: 'center', justifyContent: 'center' }}><Text kind="small" weight={600} tone="muted">{marks[id] ?? id.slice(0, 2)}</Text></View>; };
export const Badge = ({ children, accent }: { children: string; accent?: boolean }) => { const t = useTheme(); return <View style={{ borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: accent ? t.accentSoft : t.hover }}><Text kind="small" weight={500} tone={accent ? 'accentText' : 'muted'}>{children}</Text></View>; };
export function Segments<V extends string>({ value, onChange, items }: { value: V; onChange: (v: V) => void; items: { id: V; label: string }[] }) {
  const t = useTheme();
  return <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>{items.map((i) => <Pressable key={i.id} accessibilityRole="tab" accessibilityState={{ selected: i.id === value }} onPress={() => { tap(); onChange(i.id); }} hitSlop={4} style={{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 10, borderCurve: 'continuous', backgroundColor: i.id === value ? t.hover : 'transparent' }}><Text kind="row" weight={i.id === value ? 500 : 400} tone={i.id === value ? 'text' : 'muted'}>{i.label}</Text></Pressable>)}</View>;
}
export const Note = ({ children, bad }: { children: ReactNode; bad?: boolean }) => { const t = useTheme(); return <View accessibilityRole={bad ? 'alert' : undefined} style={{ borderWidth: 1, borderColor: bad ? t.danger : t.line, backgroundColor: t.raised, borderRadius: 12, borderCurve: 'continuous', padding: 14 }}><Text kind="row" tone={bad ? 'danger' : 'muted'} selectable>{children}</Text></View>; };
export const Empty = ({ title, children, action }: { title: string; children?: string; action?: ReactNode }) => { const t = useTheme(); return <View style={{ padding: 28, paddingVertical: 48, gap: 10, alignItems: 'flex-start' }}><Mark size={34} color={t.lineStrong} /><Text kind="heading">{title}</Text>{children ? <Text kind="row" tone="muted">{children}</Text> : null}{action}</View>; };
export const Failure = ({ error, retry }: { error: Error; retry: () => void }) => <View style={{ padding: 28, gap: 12, alignItems: 'flex-start' }}><Text kind="heading">Impossible d’afficher ces données</Text><Text kind="row" tone="muted" selectable>{error.message}</Text><Button title="Réessayer" onPress={retry} /></View>;
export function Skeleton({ rows = 6 }: { rows?: number }) {
  const t = useTheme(), still = useReducedMotion(), o = useSharedValue(1), s = useAnimatedStyle(() => ({ opacity: o.value }));
  useEffect(() => { if (!still) o.value = withRepeat(withTiming(0.45, { duration: 800 }), -1, true); }, [o, still]);
  return <Animated.View accessibilityLabel="Chargement" accessibilityRole="progressbar" style={s}>{Array.from({ length: rows }, (_, i) => <View key={i} style={{ flexDirection: 'row', gap: 12, padding: 14 }}><View style={{ width: 34, height: 34, borderRadius: 9, backgroundColor: t.hover }} /><View style={{ flex: 1, gap: 8, justifyContent: 'center' }}><View style={{ height: 12, width: '45%', borderRadius: 4, backgroundColor: t.hover }} /><View style={{ height: 10, width: '80%', borderRadius: 4, backgroundColor: t.hover }} /></View></View>)}</Animated.View>;
}
export function Toaster() {
  const m = useSyncExternalStore(toasts.subscribe, toasts.get, toasts.get), t = useTheme(), { bottom } = useSafeAreaInsets();
  return m ? <Animated.View key={m.id} entering={FadeInDown.duration(220)} exiting={FadeOut.duration(150)} pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 20, right: 20, bottom: bottom + 72, alignItems: 'center' }}><View style={{ backgroundColor: t.inverse, borderRadius: 12, borderCurve: 'continuous', paddingHorizontal: 16, paddingVertical: 12, maxWidth: 480 }}><Text kind="row" tone="inverseText">{m.text}</Text></View></Animated.View> : null;
}
export const refresher = (q: { isRefetching: boolean; refetch: () => unknown }) => <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />;
export const Pressed = ({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) => { const t = useTheme(); return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: t.line, opacity: pressed ? 0.6 : 1 })}>{children}</Pressable>; };
