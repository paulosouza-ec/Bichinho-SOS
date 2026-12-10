import { COLORS } from '../theme/colors';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { useFocusEffect } from '@react-navigation/native';
import { authService, notificationService } from '../services/database';
import {
  registerForPushNotificationsAsync,
  unregisterPushNotificationsAsync,
} from '../services/notifications';
import { getStoredPushToken } from '../services/tokenStorage';

const SettingsScreen = ({ navigation, route }) => {
  const [user, setUser] = useState(route?.params?.user || null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [permissionLabel, setPermissionLabel] = useState('Verificando...');
  const [unreadCount, setUnreadCount] = useState(0);
  const [togglingPush, setTogglingPush] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadSettingsState = useCallback(async () => {
    try {
      setLoading(true);
      const [currentUser, storedToken, notifData] = await Promise.all([
        route?.params?.user ? Promise.resolve(route.params.user) : authService.getCurrentUser(),
        getStoredPushToken(),
        notificationService.getNotifications().catch(() => ({ unreadCount: 0 })),
      ]);

      setUser(currentUser);
      setUnreadCount(notifData?.unreadCount || 0);

      if (Platform.OS === 'web') {
        setPushEnabled(false);
        setPermissionLabel('Indisponível na Web');
      } else {
        const { status } = await Notifications.getPermissionsAsync();
        const isGranted = status === 'granted';
        setPushEnabled(isGranted && Boolean(storedToken));
        setPermissionLabel(
          isGranted
            ? storedToken
              ? 'Ativas neste aparelho'
              : 'Permissão concedida (token pendente)'
            : 'Desativadas no sistema'
        );
      }
    } catch (error) {
      console.warn('Erro ao carregar configurações:', error?.message || error);
    } finally {
      setLoading(false);
    }
  }, [route?.params?.user]);

  useFocusEffect(
    useCallback(() => {
      loadSettingsState();
    }, [loadSettingsState])
  );

  const handleTogglePush = async (nextValue) => {
    if (Platform.OS === 'web') {
      Alert.alert('Aviso', 'Notificações push não estão disponíveis no navegador.');
      return;
    }

    setTogglingPush(true);
    try {
      if (nextValue) {
        const token = await registerForPushNotificationsAsync();
        if (token) {
          setPushEnabled(true);
          setPermissionLabel('Ativas neste aparelho');
        } else {
          const { status } = await Notifications.getPermissionsAsync();
          setPushEnabled(false);
          if (status !== 'granted') {
            Alert.alert(
              'Permissão necessária',
              'Ative as notificações nas configurações do aparelho para receber alertas.',
              [
                { text: 'Cancelar', style: 'cancel' },
                { text: 'Abrir Configurações', onPress: () => Linking.openSettings() },
              ]
            );
          } else {
            Alert.alert(
              'Push remoto indisponível',
              'Este ambiente (como Expo Go no Android ou emulador) não suporta registro de push remoto. As notificações no sino do app continuam funcionando normalmente.'
            );
          }
        }
      } else {
        await unregisterPushNotificationsAsync();
        setPushEnabled(false);
        setPermissionLabel('Desativadas neste aparelho');
      }
    } finally {
      setTogglingPush(false);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Sair da Conta',
      'Você tem certeza que deseja encerrar a sessão neste aparelho?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: async () => {
            await authService.logout();
            navigation.reset({
              index: 0,
              routes: [{ name: 'Login' }],
            });
          },
        },
      ]
    );
  };

  const appVersion = Constants.expoConfig?.version || '1.0.0';

  if (loading && !user) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.sectionHeader}>Notificações</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowIconBox}>
            <MaterialIcons name="notifications-active" size={22} color={COLORS.primary} />
          </View>
          <View style={styles.rowContent}>
            <Text style={styles.rowTitle}>Notificações Push</Text>
            <Text style={styles.rowSubtitle}>{permissionLabel}</Text>
          </View>
          {togglingPush ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Switch
              value={pushEnabled}
              onValueChange={handleTogglePush}
              trackColor={{ false: COLORS.border, true: COLORS.primaryBorder }}
              thumbColor={pushEnabled ? COLORS.primary : COLORS.background}
            />
          )}
        </View>

        <View style={styles.divider} />

        <TouchableOpacity
          style={styles.row}
          onPress={() => user && navigation.navigate('Notifications', { user })}
          activeOpacity={0.75}
        >
          <View style={styles.rowIconBox}>
            <MaterialIcons name="inbox" size={22} color={COLORS.secondary} />
          </View>
          <View style={styles.rowContent}>
            <Text style={styles.rowTitle}>Central de Notificações</Text>
            <Text style={styles.rowSubtitle}>Histórico de alertas de denúncias e comentários</Text>
          </View>
          {unreadCount > 0 && (
            <View style={styles.unreadPill}>
              <Text style={styles.unreadPillText}>{unreadCount}</Text>
            </View>
          )}
          <MaterialIcons name="chevron-right" size={22} color={COLORS.textMuted} />
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionHeader}>Conta e Segurança</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowIconBox}>
            <MaterialIcons name="verified-user" size={22} color={COLORS.primary} />
          </View>
          <View style={styles.rowContent}>
            <Text style={styles.rowTitle}>{user?.name || 'Usuário'}</Text>
            <Text style={styles.rowSubtitle}>
              {user?.email || ''} • {user?.user_type === 'agency' ? 'Agência / ONG' : 'Usuário comum'}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <TouchableOpacity
          style={styles.row}
          onPress={() => navigation.navigate('Editar Perfil')}
          activeOpacity={0.75}
        >
          <View style={styles.rowIconBox}>
            <MaterialIcons name="manage-accounts" size={22} color={COLORS.text} />
          </View>
          <View style={styles.rowContent}>
            <Text style={styles.rowTitle}>Editar Perfil e Alterar Senha</Text>
            <Text style={styles.rowSubtitle}>Nome, apelido, telefone e credenciais</Text>
          </View>
          <MaterialIcons name="chevron-right" size={22} color={COLORS.textMuted} />
        </TouchableOpacity>

        <View style={styles.divider} />

        <TouchableOpacity
          style={styles.row}
          onPress={() => user && navigation.navigate('Profile', { userId: user.id })}
          activeOpacity={0.75}
        >
          <View style={styles.rowIconBox}>
            <MaterialIcons name="person" size={22} color={COLORS.text} />
          </View>
          <View style={styles.rowContent}>
            <Text style={styles.rowTitle}>Meu Perfil</Text>
            <Text style={styles.rowSubtitle}>Foto, biografia e suas denúncias</Text>
          </View>
          <MaterialIcons name="chevron-right" size={22} color={COLORS.textMuted} />
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionHeader}>Sessão</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowIconBox}>
            <MaterialIcons name="lock" size={22} color={COLORS.primary} />
          </View>
          <View style={styles.rowContent}>
            <Text style={styles.rowTitle}>Sessão Segura Ativa</Text>
            <Text style={styles.rowSubtitle}>Tokens protegidos via SecureStore com renovação automática</Text>
          </View>
        </View>

        <View style={styles.divider} />

        <TouchableOpacity style={styles.row} onPress={handleLogout} activeOpacity={0.75}>
          <View style={[styles.rowIconBox, { backgroundColor: COLORS.dangerSoft }]}>
            <MaterialIcons name="logout" size={22} color={COLORS.danger} />
          </View>
          <View style={styles.rowContent}>
            <Text style={[styles.rowTitle, { color: COLORS.danger }]}>Sair da Conta</Text>
            <Text style={styles.rowSubtitle}>Encerra a sessão atual e revoga o refresh token</Text>
          </View>
          <MaterialIcons name="chevron-right" size={22} color={COLORS.danger} />
        </TouchableOpacity>
      </View>

      <Text style={styles.versionText}>Bichinho-SOS • Versão {appVersion}</Text>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 16, paddingBottom: 32 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginTop: 8,
    marginLeft: 4,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginBottom: 14,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },
  rowIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  rowContent: { flex: 1, marginRight: 8 },
  rowTitle: { fontSize: 15, fontWeight: '600', color: COLORS.text },
  rowSubtitle: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  divider: { height: 1, backgroundColor: COLORS.background },
  unreadPill: {
    backgroundColor: COLORS.dangerAccent,
    borderRadius: 10,
    minWidth: 22,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    marginRight: 6,
  },
  unreadPillText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  versionText: {
    textAlign: 'center',
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 8,
  },
});

export default SettingsScreen;
