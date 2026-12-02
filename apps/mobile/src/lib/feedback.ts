import * as Haptics from 'expo-haptics';

type Message = { id: number; text: string; bad?: boolean };
let current: Message | null = null, timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>(), emit = () => listeners.forEach((f) => f());
export const toasts = { subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; }, get: () => current };
export function toast(text: string, bad = false) {
  clearTimeout(timer);
  current = { id: Date.now(), text, bad }; emit();
  timer = setTimeout(() => { current = null; emit(); }, bad ? 6000 : 3000);
  if (process.env.EXPO_OS !== 'web') void Haptics.notificationAsync(bad ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success).catch(() => {});
}
export const tap = () => { if (process.env.EXPO_OS !== 'web') void Haptics.selectionAsync().catch(() => {}); };
