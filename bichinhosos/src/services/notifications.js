import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import api from './api';
import { COLORS } from '../theme/colors';
import {
  clearStoredPushToken,
  getStoredPushToken,
  savePushToken,
} from './tokenStorage';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

/**
 * Solicita permissão, obtém o Expo Push Token e registra no servidor.
 * Em simuladores, web ou Expo Go sem supporte remoto, retorna null sem quebrar o app.
 */
export async function registerForPushNotificationsAsync() {
  try {
    if (Platform.OS === 'web' || !Device.isDevice) {
      return null;
    }

    // No Expo Go Android (SDK 53+), push remoto não é suportado e chamadas nativas de canal podem falhar.
    const isExpoGo =
      Constants?.executionEnvironment === 'storeClient' ||
      Constants?.appOwnership === 'expo';
    if (Platform.OS === 'android' && isExpoGo) {
      return null;
    }

    if (Platform.OS === 'android') {
      try {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Notificações Bichinho-SOS',
          importance: Notifications.AndroidImportance?.MAX ?? 5,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: COLORS.primary,
        });
      } catch (_) {
        // Evita que erro nativo de criação de canal impeça o fluxo de permissão/token
      }
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    const tokenResponse = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = tokenResponse?.data;
    if (!token) return null;

    await savePushToken(token);
    await api.post('/users/push-token', {
      token,
      platform: Platform.OS,
    });

    return token;
  } catch (error) {
    console.warn('[push] Não foi possível registrar push token:', error?.message || error);
    return null;
  }
}

/**
 * Desvincula o token do aparelho no servidor ao encerrar a sessão.
 */
export async function unregisterPushNotificationsAsync() {
  try {
    const token = await getStoredPushToken();
    if (token) {
      await api.delete('/users/push-token', { data: { token } });
    }
  } catch (_) {
    // Não bloqueia logout se o servidor estiver inacessível
  } finally {
    await clearStoredPushToken();
  }
}
