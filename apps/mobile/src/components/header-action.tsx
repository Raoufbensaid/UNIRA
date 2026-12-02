import { router, type Href } from 'expo-router';
import { Pressable } from 'react-native';
import { Icon, type IconName } from './ui';

export const HeaderAction = ({ label, icon, to, onPress }: { label: string; icon: IconName; to?: Href; onPress?: () => void }) => <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress ?? (() => to && router.push(to))} style={({ pressed }) => ({ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}><Icon name={icon} size={22} tone="text" /></Pressable>;
export const icons = {
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' }, bell: { ios: 'bell', android: 'notifications', web: 'notifications' }, compose: { ios: 'square.and.pencil', android: 'edit_square', web: 'edit_square' }, plus: { ios: 'plus', android: 'add', web: 'add' },
  reply: { ios: 'arrowshape.turn.up.left', android: 'reply', web: 'reply' }, archive: { ios: 'archivebox', android: 'archive', web: 'archive' }, more: { ios: 'ellipsis', android: 'more_vert', web: 'more_vert' }, send: { ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' },
  flag: { ios: 'flag.fill', android: 'flag', web: 'flag' }, warn: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }, next: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }, back: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
} satisfies Record<string, IconName>;
