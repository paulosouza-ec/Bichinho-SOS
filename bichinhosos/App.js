import React from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { 
  createDrawerNavigator, 
  DrawerContentScrollView, 
  DrawerItemList, 
  DrawerItem 
} from '@react-navigation/drawer';
import { MaterialIcons } from '@expo/vector-icons';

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

// --- IMPORTANDO A NOVA TELA ---
import EditProfileScreen from './src/screens/EditProfileScreen'; 

// --- Telas de Exemplo (Placeholders) ---
const MapScreen = () => (
  <View style={styles.placeholderContainer}><Text style={styles.placeholderText}>Tela do Mapa</Text></View>
);
// EditProfileScreen não é mais um placeholder
const AchievementsScreen = () => (
  <View style={styles.placeholderContainer}><Text style={styles.placeholderText}>Tela de Conquistas</Text></View>
);
const SettingsScreen = () => (
  <View style={styles.placeholderContainer}><Text style={styles.placeholderText}>Tela de Configurações</Text></View>
);

const styles = StyleSheet.create({
  placeholderContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f0f2f5' },
  placeholderText: { fontSize: 18, color: '#7f8c8d' }
});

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
        tabBarActiveTintColor: '#27ae60',
        tabBarInactiveTintColor: 'gray',
        tabBarLabel: route.name === 'PerfilTab' ? 'Perfil' : route.name, // Garante o rótulo correto
      })}
    >
      <Tab.Screen name="Feed" component={HomeScreen} initialParams={{ user }} />
      <Tab.Screen name="Mapa" component={MapScreen} />
      {/* A tela na aba agora tem um nome único para não conflitar com a do Stack */}
      <Tab.Screen name="PerfilTab" component={ProfileScreen} initialParams={{ userId: user.id }}/>
    </Tab.Navigator>
  );
}

/**
 * 2. CONTEÚDO CUSTOMIZADO DO MENU LATERAL
 */
function CustomDrawerContent(props) {
    return (
      <DrawerContentScrollView {...props}>
        <DrawerItemList {...props} />
        <DrawerItem
          label="Sair"
          onPress={() => 
            Alert.alert(
              "Sair da Conta",
              "Você tem certeza que deseja sair?",
              [
                { text: "Cancelar", style: "cancel" },
                { 
                  text: "Sair", 
                  style: 'destructive',
                  onPress: () => {
                    props.navigation.reset({
                      index: 0,
                      routes: [{ name: 'Login' }],
                    });
                  }
                }
              ]
            )
          }
          icon={({ color, size }) => <MaterialIcons name="logout" color={color} size={size} />}
        />
      </DrawerContentScrollView>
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
              headerStyle: { backgroundColor: '#27ae60' },
              headerTintColor: '#fff',
              headerTitleStyle: { fontWeight: 'bold' },
            }}
        >
            <Drawer.Screen 
                name="Início" 
                component={TabNavigator} 
                initialParams={{ user }} 
                options={{ headerShown: false }}
            />
            {/* --- SUBSTITUINDO O PLACEHOLDER PELA TELA REAL --- */}
            <Drawer.Screen 
                name="Editar Perfil" 
                component={EditProfileScreen} 
                initialParams={{ user }} // Passa o objeto user para a tela
            />
            <Drawer.Screen name="Conquistas" component={AchievementsScreen} />
            <Drawer.Screen name="Configurações" component={SettingsScreen} />
        </Drawer.Navigator>
    );
}

/**
 * 4. NAVEGADOR PRINCIPAL (STACK)
 */
export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator 
        initialRouteName="Login"
        screenOptions={{
            headerStyle: { backgroundColor: '#27ae60' },
            headerTintColor: '#fff',
            headerTitleStyle: { fontWeight: 'bold' },
        }}
      >
        {/* Telas de Autenticação */}
        <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }}/>
        <Stack.Screen name="Register" component={RegisterScreen} options={{ title: 'Cadastro' }}/>
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ title: 'Esqueci a Senha' }} />
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} options={{ title: 'Redefinir Senha' }} />

        {/* Estrutura principal do app para usuários comuns */}
        <Stack.Screen
            name="AppPrincipal"
            component={DrawerNavigator}
            options={{ headerShown: false }}
        />

        {/* A tela da agência continua separada */}
        <Stack.Screen name="AgencyHome" component={AgencyHomeScreen} options={{ headerShown: false }}/>
        
        {/* Telas que abrem por cima de tudo */}
        <Stack.Screen name="Report" component={ReportScreen} options={{ title: 'Nova Denúncia' }}/>
        <Stack.Screen name="ReportDetail" component={ReportDetailScreen} options={{ headerShown: false }}/>
        
        {/* CORREÇÃO: Adicionando a tela de Perfil aqui para que seja alcançável de qualquer lugar */}
        <Stack.Screen 
          name="Profile" 
          component={ProfileScreen}
          options={{ title: 'Meu Perfil' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}