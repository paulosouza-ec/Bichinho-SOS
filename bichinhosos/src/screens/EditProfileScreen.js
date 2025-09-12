import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Image,
  LayoutAnimation,
  Platform,
  UIManager,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { authService } from '../services/database';
import { useFocusEffect } from '@react-navigation/native';

// Habilitar LayoutAnimation para Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Hook para debounce da verificação de apelido
const useDebounce = (value, delay) => {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
};

const EditProfileScreen = ({ navigation, route }) => {
  const { user: initialUser } = route.params; 

  const [user, setUser] = useState(null);
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Estados para verificação de apelido
  const [isNicknameAvailable, setIsNicknameAvailable] = useState(true);
  const [isCheckingNickname, setIsCheckingNickname] = useState(false);
  const debouncedNickname = useDebounce(nickname, 500);

  // --- NOVOS ESTADOS PARA ALTERAÇÃO DE SENHA ---
  const [passwordSectionVisible, setPasswordSectionVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);


  const loadUserData = useCallback(async () => {
    try {
      setLoading(true);
      const profileData = await authService.getUserProfile(initialUser.id);
      setUser(profileData);
      setName(profileData.name || '');
      setNickname(profileData.nickname || '');
      setPhone(profileData.phone || '');
    } catch (error) {
      Alert.alert('Erro', 'Não foi possível carregar os dados do seu perfil.');
    } finally {
      setLoading(false);
    }
  }, [initialUser.id]);
  
  useFocusEffect(useCallback(() => { loadUserData(); }, [loadUserData]));

  useEffect(() => {
    const checkNickname = async () => {
      if (debouncedNickname && debouncedNickname.toLowerCase() !== user?.nickname?.toLowerCase()) {
        setIsCheckingNickname(true);
        try {
          const result = await authService.checkNickname(debouncedNickname);
          setIsNicknameAvailable(result.available);
        } catch {
          setIsNicknameAvailable(false);
        } finally {
          setIsCheckingNickname(false);
        }
      } else {
        setIsNicknameAvailable(true);
      }
    };
    if(user) checkNickname();
  }, [debouncedNickname, user]);


  const handleSave = async () => {
    if (!name.trim() || !nickname.trim()) {
      Alert.alert('Atenção', 'Nome e apelido são obrigatórios.');
      return;
    }
    if (!isNicknameAvailable) {
      Alert.alert('Atenção', 'O apelido escolhido já está em uso.');
      return;
    }

    setIsSaving(true);
    try {
      const updatedUser = await authService.updateUserProfile(user.id, { name, nickname, phone });
      setUser(updatedUser);
      Alert.alert('Sucesso', 'Perfil atualizado com sucesso!');
      navigation.goBack();
    } catch (error) {
      Alert.alert('Erro', error.message);
    } finally {
      setIsSaving(false);
    }
  };

  // --- NOVA FUNÇÃO PARA ALTERAR A SENHA ---
  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      Alert.alert('Atenção', 'Preencha todos os campos de senha.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Atenção', 'As novas senhas não coincidem.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert('Atenção', 'A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const response = await authService.changePassword(user.id, currentPassword, newPassword);
      Alert.alert('Sucesso', response.message);
      // Limpar campos e fechar seção
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSectionVisible(false);
    } catch (error) {
      Alert.alert('Erro', error.message);
    } finally {
      setIsChangingPassword(false);
    }
  };

  const togglePasswordSection = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setPasswordSectionVisible(!passwordSectionVisible);
  };

  const renderNicknameStatus = () => {
    if (isCheckingNickname) return <ActivityIndicator size="small" color="#f39c12" />;
    if (nickname.toLowerCase() !== user?.nickname?.toLowerCase()) {
      return <MaterialIcons name={isNicknameAvailable ? "check-circle" : "error"} size={20} color={isNicknameAvailable ? "#2ecc71" : "#c0392b"} />;
    }
    return null;
  };

  if (loading) {
    return <View style={styles.loadingContainer}><ActivityIndicator size="large" color="#27ae60" /></View>;
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      <View style={styles.header}>
        <Image
          source={{ uri: user?.profile_pic || 'https://cdn-icons-png.flaticon.com/512/1946/1946429.png' }}
          style={styles.profileImage}
        />
        <Text style={styles.infoText}>Para alterar sua foto, vá até a tela de Perfil.</Text>
      </View>
      
      <View style={styles.form}>
        {/* --- CAMPOS EXISTENTES --- */}
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Nome Completo</Text>
          <View style={styles.inputContainer}>
            <MaterialIcons name="person" size={20} color="#7f8c8d" style={styles.icon} />
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Seu nome completo" />
          </View>
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Apelido</Text>
          <View style={styles.inputContainer}>
            <MaterialIcons name="alternate-email" size={20} color="#7f8c8d" style={styles.icon} />
            <TextInput style={styles.input} value={nickname} onChangeText={setNickname} placeholder="Seu nome de usuário" autoCapitalize="none"/>
            <View style={styles.validationIcon}>{renderNicknameStatus()}</View>
          </View>
          {!isNicknameAvailable && nickname.toLowerCase() !== user?.nickname?.toLowerCase() && <Text style={styles.errorText}>Este apelido já está em uso.</Text>}
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Telefone (Opcional)</Text>
          <View style={styles.inputContainer}>
            <MaterialIcons name="phone" size={20} color="#7f8c8d" style={styles.icon} />
            <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="(00) 00000-0000" keyboardType="phone-pad" />
          </View>
        </View>

        {/* --- NOVA SEÇÃO DE ALTERAÇÃO DE SENHA --- */}
        <View style={styles.divider} />

        <TouchableOpacity style={styles.collapsibleHeader} onPress={togglePasswordSection}>
          <Text style={styles.collapsibleTitle}>Alterar Senha</Text>
          <MaterialIcons name={passwordSectionVisible ? "keyboard-arrow-up" : "keyboard-arrow-down"} size={24} color="#2c3e50" />
        </TouchableOpacity>

        {passwordSectionVisible && (
          <View style={styles.passwordSection}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Senha Atual</Text>
              <View style={styles.inputContainer}>
                <MaterialIcons name="lock" size={20} color="#7f8c8d" style={styles.icon} />
                <TextInput style={styles.input} value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry placeholder="Sua senha atual" />
              </View>
            </View>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Nova Senha</Text>
              <View style={styles.inputContainer}>
                <MaterialIcons name="lock-outline" size={20} color="#7f8c8d" style={styles.icon} />
                <TextInput style={styles.input} value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="Mínimo de 6 caracteres" />
              </View>
            </View>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Confirmar Nova Senha</Text>
              <View style={styles.inputContainer}>
                <MaterialIcons name="lock-outline" size={20} color="#7f8c8d" style={styles.icon} />
                <TextInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry placeholder="Repita a nova senha" />
              </View>
            </View>
            <TouchableOpacity 
              style={[styles.changePasswordButton, isChangingPassword && styles.saveButtonDisabled]} 
              onPress={handleChangePassword} 
              disabled={isChangingPassword}
            >
              {isChangingPassword ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveButtonText}>Confirmar Nova Senha</Text>}
            </TouchableOpacity>
          </View>
        )}
      </View>
      
      <TouchableOpacity 
        style={[styles.saveButton, (isSaving || !isNicknameAvailable) && styles.saveButtonDisabled]} 
        onPress={handleSave}
        disabled={isSaving || !isNicknameAvailable}
      >
        {isSaving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveButtonText}>Salvar Alterações</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
};

// --- ESTILOS ATUALIZADOS ---
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f0f2f5' },
  contentContainer: { padding: 20 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f0f2f5' },
  header: { alignItems: 'center', marginBottom: 30 },
  profileImage: { width: 120, height: 120, borderRadius: 60, borderWidth: 3, borderColor: '#27ae60', marginBottom: 15 },
  infoText: { fontSize: 14, color: '#7f8c8d', textAlign: 'center' },
  form: { width: '100%' },
  inputGroup: { marginBottom: 20 },
  label: { fontSize: 14, color: '#2c3e50', marginBottom: 8, fontWeight: '500' },
  inputContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#e0e0e0', height: 50 },
  icon: { marginHorizontal: 15 },
  input: { flex: 1, fontSize: 16, color: '#333' },
  validationIcon: { marginRight: 15 },
  errorText: { color: '#c0392b', fontSize: 12, marginTop: 5, marginLeft: 5 },
  saveButton: { backgroundColor: '#27ae60', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 20, elevation: 2 },
  saveButtonDisabled: { backgroundColor: '#a5d6a7' },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  
  // --- NOVOS ESTILOS ---
  divider: { height: 1, backgroundColor: '#e0e0e0', marginVertical: 20 },
  collapsibleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
  collapsibleTitle: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50' },
  passwordSection: { marginTop: 15, paddingLeft: 5 },
  changePasswordButton: { backgroundColor: '#34495e', padding: 15, borderRadius: 10, alignItems: 'center', elevation: 2 },
});

export default EditProfileScreen;