import { Stack } from 'expo-router';
import { useTheme } from './ui';

export function useStackOptions() {
  const t = useTheme();
  return { headerStyle: { backgroundColor: t.canvas }, headerTintColor: t.text, headerTitleStyle: { fontFamily: 'Inter_600SemiBold', color: t.text }, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' as const, contentStyle: { backgroundColor: t.canvas } };
}
export const TabStack = ({ title, right }: { title: string; right?: () => React.ReactNode }) => <Stack screenOptions={useStackOptions()}><Stack.Screen name="index" options={{ title, headerRight: right }} /></Stack>;
