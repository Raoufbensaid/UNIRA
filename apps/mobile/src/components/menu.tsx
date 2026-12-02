import { useEffect, useState } from 'react';
import { ActionSheetIOS, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tap } from '@/lib/feedback';
import { Row, Text, useTheme } from './ui';

export type Action = { title: string; run: () => void; danger?: boolean };
type Sheet = { title: string; actions: Action[] };
let show: ((s: Sheet) => void) | undefined;
/** Menu d'appui long : feuille système sur iOS, feuille du bas ailleurs. */
export function openMenu(title: string, actions: Action[]) {
  tap();
  if (process.env.EXPO_OS !== 'ios') { show?.({ title, actions }); return; }
  const danger = actions.findIndex((a) => a.danger);
  ActionSheetIOS.showActionSheetWithOptions({ title, options: [...actions.map((a) => a.title), 'Annuler'], cancelButtonIndex: actions.length, ...(danger >= 0 ? { destructiveButtonIndex: danger } : {}) }, (i) => actions[i]?.run());
}
export function MenuHost() {
  const [sheet, setSheet] = useState<Sheet | null>(null), t = useTheme(), { bottom } = useSafeAreaInsets(), close = () => setSheet(null);
  useEffect(() => { show = setSheet; return () => { show = undefined; }; }, []);
  return (
    <Modal visible={!!sheet} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Pressable accessibilityLabel="Fermer le menu" onPress={close} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(17,19,24,0.45)' }}>
        <View style={{ backgroundColor: t.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 16, paddingBottom: bottom + 12 }}>
          <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}><Text kind="small" tone="muted" numberOfLines={2}>{sheet?.title}</Text></View>
          {sheet?.actions.map((a) => <Row key={a.title} title={a.title} onPress={() => { close(); a.run(); }} style={a.danger ? { borderLeftWidth: 3, borderLeftColor: t.danger } : undefined} />)}
        </View>
      </Pressable>
    </Modal>
  );
}
