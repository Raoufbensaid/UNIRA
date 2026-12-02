import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { api, rememberPush } from './api';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
export async function enablePush() {
  if (!Device.isDevice) throw new Error('Les notifications demandent un vrai téléphone.');
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) throw new Error('Cette version de l’application n’est pas reliée au service de notifications.');
  if (process.env.EXPO_OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'Notifications', importance: Notifications.AndroidImportance.DEFAULT });
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) throw new Error('Autorisez les notifications dans les réglages du téléphone.');
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api('/auth/push', { body: { token: data, platform: process.env.EXPO_OS } });
  await rememberPush(data);
}
