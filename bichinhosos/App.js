import { COLORS } from './src/theme/colors';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, Alert, ActivityIndicator, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { setUnauthorizedHandler } from './src/services/api';
import { authService, reportService } from './src/services/database';
import { registerForPushNotificationsAsync } from './src/services/notifications';
import { clearTokens, getAccessToken, getRefreshToken } from './src/services/tokenStorage';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { 
  createDrawerNavigator, 
  DrawerContentScrollView, 
  DrawerItemList, 
  DrawerItem 
} from '@react-navigation/drawer';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Importando suas telas existentes
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import HomeScreen from './src/screens/HomeScreen';
import ReportScreen from './src/screens/ReportScreen';
import ReportDetailScreen from './src/screens/ReportDetailScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import AgencyHomeScreen from './src/screens/AgencyHomeScreen';
import ForgotPasswordScreen from './src/screens/ForgotPasswordScreen';
import ResetPasswordScreen from './src/screens/ResetPasswordScreen';
import NotificationsScreen from './src/screens/NotificationsScreen';

// --- IMPORTANDO AS TELAS DE PERFIL, CONQUISTAS E CONFIGURAÇÕES ---
import EditProfileScreen from './src/screens/EditProfileScreen';
import AchievementsScreen from './src/screens/AchievementsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import EducationalGuideScreen from './src/screens/EducationalGuideScreen';
import HowToUseScreen from './src/screens/HowToUseScreen';
import MapScreen from './src/screens/MapScreen';

const styles = StyleSheet.create({
  placeholderContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  placeholderText: { fontSize: 18, color: COLORS.textMuted },
  sessionLoader: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  drawerContainer: { flex: 1, backgroundColor: '#fff' },
  drawerItemsContainer: { paddingTop: 8 },
  drawerFooter: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
    paddingHorizontal: 12,
  },
  drawerLogoutItem: { borderRadius: 12 },
  drawerLogoutLabel: { color: COLORS.danger, fontWeight: '600', fontSize: 15 },
});

const navigationRef = createNavigationContainerRef();

// --- Definição dos Navegadores ---
const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();
const Drawer = createDrawerNavigator();

/**
 * 1. NAVEGADOR DE ABAS (INFERIOR)
 */
function TabNavigator({ route }) {
  const { user } = route.params;

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ color, size }) => {
          let iconName;
          if (route.name === 'Feed') iconName = 'rss-feed';
          else if (route.name === 'Mapa') iconName = 'map';
          else if (route.name === 'PerfilTab') iconName = 'person'; // Renomeado para evitar conflito
          return <MaterialIcons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: 'gray',
        tabBarLabel: route.name === 'PerfilTab' ? 'Perfil' : route.name, // Garante o rótulo correto
      })}
    >
      <Tab.Screen name="Feed" component={HomeScreen} initialParams={{ user }} />
      <Tab.Screen name="Mapa" component={MapScreen} initialParams={{ user }} />
      {/* A tela na aba agora tem um nome único para não conflitar com a do Stack */}
      <Tab.Screen name="PerfilTab" component={ProfileScreen} initialParams={{ userId: user.id }}/>
    </Tab.Navigator>
  );
}

/**
 * 2. CONTEÚDO CUSTOMIZADO DO MENU LATERAL
 */
function CustomDrawerContent(props) {
  const insets = useSafeAreaInsets();

  const handleLogoutPress = () => {
    Alert.alert(
      'Sair da Conta',
      'Você tem certeza que deseja sair?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: async () => {
            await authService.logout();
            props.navigation.reset({
              index: 0,
              routes: [{ name: 'Login' }],
            });
          },
        },
      ]
    );
  };

  return (
    <View style={styles.drawerContainer}>
      <DrawerContentScrollView
        {...props}
        contentContainerStyle={{ paddingTop: insets.top + 24 }}
      >
        <View style={styles.drawerItemsContainer}>
          <DrawerItemList {...props} />
        </View>
      </DrawerContentScrollView>

      <View style={[styles.drawerFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <DrawerItem
          label="Sair"
          labelStyle={styles.drawerLogoutLabel}
          style={styles.drawerLogoutItem}
          onPress={handleLogoutPress}
          icon={({ size }) => <MaterialIcons name="logout" color={COLORS.danger} size={size} />}
        />
      </View>
    </View>
  );
}

/**
 * 3. NAVEGADOR DE MENU LATERAL (DRAWER)
 */
function DrawerNavigator({ route }) {
  const { user } = route.params;

  return (
    <Drawer.Navigator
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: 'bold' },
        drawerActiveTintColor: COLORS.primary,
        drawerActiveBackgroundColor: COLORS.primarySoft,
        drawerInactiveTintColor: COLORS.text,
        drawerItemStyle: {
          marginVertical: 8,
          borderRadius: 12,
        },
        drawerLabelStyle: {
          fontSize: 15,
          fontWeight: '600',
        },
      }}
    >
      <Drawer.Screen
        name="Início"
        component={TabNavigator}
        initialParams={{ user }}
        options={{
          headerShown: false,
          drawerIcon: ({ color, size }) => <MaterialIcons name="home" size={size} color={color} />,
        }}
      />
      <Drawer.Screen
        name="Editar Perfil"
        component={EditProfileScreen}
        initialParams={{ user }}
        options={{
          headerShown: false,
          drawerIcon: ({ color, size }) => <MaterialIcons name="person-outline" size={size} color={color} />,
        }}
      />
      <Drawer.Screen
        name="Conquistas"
        component={AchievementsScreen}
        initialParams={{ user }}
        options={{
          drawerIcon: ({ color, size }) => <MaterialIcons name="emoji-events" size={size} color={color} />,
        }}
      />
      <Drawer.Screen
        name="Configurações"
        component={SettingsScreen}
        initialParams={{ user }}
        options={{
          drawerIcon: ({ color, size }) => <MaterialIcons name="settings" size={size} color={color} />,
        }}
      />
      <Drawer.Screen
        name="Base Educacional"
        component={EducationalGuideScreen}
        options={{
          drawerIcon: ({ color, size }) => <MaterialIcons name="menu-book" size={size} color={color} />,
        }}
      />
      <Drawer.Screen
        name="Como Usar"
        component={HowToUseScreen}
        initialParams={{ user }}
        options={{
          drawerIcon: ({ color, size }) => <MaterialIcons name="help-outline" size={size} color={color} />,
        }}
      />
    </Drawer.Navigator>
  );
}

/**
 * 4. NAVEGADOR PRINCIPAL (STACK)
 */
export default function App() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [initialSession, setInitialSession] = useState({
    routeName: 'Login',
    params: undefined,
  });
  const handledNotificationRef = useRef(null);

  const openReportFromNotification = useCallback(async (response) => {
    const requestId = response?.notification?.request?.identifier;
    const reportId = response?.notification?.request?.content?.data?.reportId;
    if (!reportId || (requestId && handledNotificationRef.current === requestId)) {
      return;
    }
    if (requestId) {
      handledNotificationRef.current = requestId;
    }

    try {
      const [accessToken, refreshToken] = await Promise.all([
        getAccessToken(),
        getRefreshToken(),
      ]);
      if (!accessToken && !refreshToken) return;

      const [report, currentUser] = await Promise.all([
        reportService.getReportById(reportId),
        authService.getCurrentUser(),
      ]);

      if (report && currentUser && navigationRef.isReady()) {
        navigationRef.navigate('ReportDetail', { report, user: currentUser });
      }
    } catch (error) {
      console.warn('[push] Erro ao abrir denúncia da notificação:', error?.message || error);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (navigationRef.isReady()) {
        navigationRef.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });
      }
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      try {
        const [accessToken, refreshToken] = await Promise.all([
          getAccessToken(),
          getRefreshToken(),
        ]);

        if (!accessToken && !refreshToken) {
          return;
        }

        const user = await authService.getCurrentUser();
        if (mounted && user) {
          setInitialSession({
            routeName: user.user_type === 'agency' ? 'AgencyHome' : 'AppPrincipal',
            params: { user },
          });
          registerForPushNotificationsAsync().catch(() => {});
        }
      } catch (_) {
        await clearTokens();
      } finally {
        if (mounted) {
          setCheckingSession(false);
        }
      }
    }

    restoreSession();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      openReportFromNotification(response);
    });

    if (!checkingSession && initialSession.routeName !== 'Login') {
      Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (response) {
            openReportFromNotification(response);
          }
        })
        .catch(() => {});
    }

    return () => {
      subscription.remove();
    };
  }, [checkingSession, initialSession.routeName, openReportFromNotification]);

  if (checkingSession) {
    return (
      <View style={styles.sessionLoader}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator 
        initialRouteName={initialSession.routeName}
        screenOptions={{
            headerStyle: { backgroundColor: COLORS.primary },
            headerTintColor: '#fff',
            headerTitleStyle: { fontWeight: 'bold' },
        }}
      >
        {/* Telas de Autenticação */}
        <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }}/>
        <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }}/>
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ headerShown: false }} />
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} options={{ headerShown: false }} />

        {/* Estrutura principal do app para usuários comuns */}
        <Stack.Screen
            name="AppPrincipal"
            component={DrawerNavigator}
            initialParams={initialSession.routeName === 'AppPrincipal' ? initialSession.params : undefined}
            options={{ headerShown: false }}
        />

        {/* A tela da agência continua separada */}
        <Stack.Screen
          name="AgencyHome"
          component={AgencyHomeScreen}
          initialParams={initialSession.routeName === 'AgencyHome' ? initialSession.params : undefined}
          options={{ headerShown: false }}
        />
        
        {/* Telas que abrem por cima de tudo */}
        <Stack.Screen name="Report" component={ReportScreen} options={{ headerShown: false }}/>
        <Stack.Screen name="ReportDetail" component={ReportDetailScreen} options={{ headerShown: false }}/>
        <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ headerShown: false }}/>
        <Stack.Screen name="Map" component={MapScreen} options={{ headerShown: false }}/>
        
        {/* CORREÇÃO: Adicionando a tela de Perfil aqui para que seja alcançável de qualquer lugar */}
        <Stack.Screen 
          name="Profile" 
          component={ProfileScreen}
          options={{ headerShown: false }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}