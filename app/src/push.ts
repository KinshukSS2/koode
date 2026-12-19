import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { api } from './api';

let done = false;

// Asks once there's a trip, when it's clear what the notifications are for.
// Needs an installed build: Expo Go can't receive them, so it's skipped there.
export async function allowNotifications() {
  if (done || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) return;
  done = true;
  try {
    const N = require('expo-notifications') as typeof import('expo-notifications');
    // The open screen already refreshes itself, so nothing pops up over it.
    N.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }) });
    if (Platform.OS === 'android') await N.setNotificationChannelAsync('rides', { name: 'Rides and messages', importance: N.AndroidImportance.HIGH });
    const { granted } = await N.requestPermissionsAsync();
    if (!granted) return;
    const { data } = await N.getExpoPushTokenAsync({ projectId });
    await api('POST', '/push', { token: data });
  } catch (e) {
    done = false;
    console.warn('Notifications are off:', e);
  }
}
export const notificationsSignedOut = () => { done = false; };
