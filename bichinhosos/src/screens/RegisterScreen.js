import { COLORS } from '../theme/colors';
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authService } from '../services/database';
import UserAvatar from '../components/UserAvatar';

const FormField = ({
  label,
  icon,
  fieldKey,
  focusedField,
  setFocusedField,
  rightElement,
  ...inputProps
}) => {
  const isFocused = focusedField === fieldKey;

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputContainer, isFocused && styles.inputContainerFocused]}>
        <MaterialIcons
          name={icon}
          size={20}
          color={isFocused ? COLORS.primary : COLORS.textMuted}
          style={styles.inputIcon}
        />
        <TextInput
          style={styles.input}
          placeholderTextColor={COLORS.textMuted}
          onFocus={() => setFocusedField(fieldKey)}
          onBlur={() => setFocusedField(null)}
          {...inputProps}
        />
        {rightElement}
      </View>
    </View>
  );
};

const RegisterScreen = ({ navigation }) => {
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [profilePic, setProfilePic] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [userType, setUserType] = useState('common');
  const [focusedField, setFocusedField] = useState(null);

  // Estados para usuário 'common'
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');

  // Estados para usuário 'agency'
  const [organizationName, setOrganizationName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [address, setAddress] = useState('');

  const pickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permissão necessária', 'Precisamos de acesso à sua galeria para selecionar uma foto.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets[0].uri) {
        setProfilePic(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Erro ao selecionar imagem:', error);
      Alert.alert('Erro', 'Não foi possível selecionar a imagem.');
    }
  };

  const handleRegister = async () => {
    if (!email || !password || !phone) {
      Alert.alert('Erro', 'Por favor, preencha os campos de email, senha e telefone.');
      return;
    }

    setLoading(true);

    try {
      let registrationData;

      if (userType === 'common') {
        if (!name || !nickname) {
          Alert.alert('Erro', 'Por favor, preencha seu nome completo e apelido.');
          setLoading(false);
          return;
        }
        if (nickname.length < 3) {
          Alert.alert('Erro', 'O apelido deve ter pelo menos 3 caracteres.');
          setLoading(false);
          return;
        }

        const nicknameResponse = await authService.checkNickname(nickname);
        if (!nicknameResponse.available) {
          Alert.alert('Erro', 'Este apelido já está em uso. Por favor, escolha outro.');
          setLoading(false);
          return;
        }

        registrationData = {
          name,
          nickname,
          email,
          password,
          phone,
          profile_pic: profilePic,
          user_type: 'common',
        };
      } else {
        if (!organizationName || !cnpj || !address) {
          Alert.alert('Erro', 'Por favor, preencha o nome da organização, CNPJ e endereço.');
          setLoading(false);
          return;
        }

        registrationData = {
          organization_name: organizationName,
          cnpj,
          address,
          email,
          password,
          phone,
          profile_pic: profilePic,
          user_type: 'agency',
        };
      }

      await authService.registerUser(registrationData);

      Alert.alert('Sucesso', 'Cadastro realizado com sucesso!', [
        { text: 'OK', onPress: () => navigation.navigate('Login') },
      ]);
    } catch (error) {
      console.error('Erro no cadastro:', error);
      Alert.alert('Erro', error.message || 'Falha ao cadastrar usuário.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.topHeader, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={styles.topHeaderText}>
          <Text style={styles.topHeaderSubtitle}>Bichinho-SOS</Text>
          <Text style={styles.topHeaderTitle}>Criar Conta</Text>
        </View>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexContainer}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContainer,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Card de tipo de conta e foto */}
          <View style={styles.card}>
            <Text style={styles.cardSectionTitle}>Perfil da conta</Text>

            <View style={styles.userTypeButtons}>
              <TouchableOpacity
                style={[styles.userTypeButton, userType === 'common' && styles.userTypeButtonActive]}
                onPress={() => setUserType('common')}
                activeOpacity={0.85}
              >
                <MaterialIcons
                  name="person"
                  size={18}
                  color={userType === 'common' ? '#fff' : COLORS.text}
                  style={styles.userTypeIcon}
                />
                <Text
                  style={[
                    styles.userTypeButtonText,
                    userType === 'common' && styles.userTypeButtonTextActive,
                  ]}
                >
                  Cidadão
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.userTypeButton, userType === 'agency' && styles.userTypeButtonActive]}
                onPress={() => setUserType('agency')}
                activeOpacity={0.85}
              >
                <MaterialIcons
                  name="security"
                  size={18}
                  color={userType === 'agency' ? '#fff' : COLORS.text}
                  style={styles.userTypeIcon}
                />
                <Text
                  style={[
                    styles.userTypeButtonText,
                    userType === 'agency' && styles.userTypeButtonTextActive,
                  ]}
                >
                  Órgão / ONG
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.profilePicContainer}>
              <TouchableOpacity onPress={pickImage} activeOpacity={0.8}>
                <UserAvatar uri={profilePic} size={92} />
                <View style={styles.cameraIcon}>
                  <MaterialIcons name="camera-alt" size={16} color="#fff" />
                </View>
              </TouchableOpacity>
              <Text style={styles.profilePicText}>
                {profilePic ? 'Alterar foto de perfil' : 'Adicionar foto (opcional)'}
              </Text>
            </View>
          </View>

          {/* Card de dados */}
          <View style={styles.card}>
            <Text style={styles.cardSectionTitle}>
              {userType === 'common' ? 'Seus dados' : 'Dados da organização'}
            </Text>

            {userType === 'common' ? (
              <>
                <FormField
                  label="Nome completo *"
                  icon="person-outline"
                  fieldKey="name"
                  focusedField={focusedField}
                  setFocusedField={setFocusedField}
                  placeholder="Digite seu nome completo"
                  value={name}
                  onChangeText={setName}
                />
                <FormField
                  label="Apelido *"
                  icon="alternate-email"
                  fieldKey="nickname"
                  focusedField={focusedField}
                  setFocusedField={setFocusedField}
                  placeholder="Escolha um nome de usuário"
                  value={nickname}
                  onChangeText={setNickname}
                  autoCapitalize="none"
                />
              </>
            ) : (
              <>
                <FormField
                  label="Nome da Organização / ONG *"
                  icon="business"
                  fieldKey="organizationName"
                  focusedField={focusedField}
                  setFocusedField={setFocusedField}
                  placeholder="Nome oficial da entidade"
                  value={organizationName}
                  onChangeText={setOrganizationName}
                />
                <FormField
                  label="CNPJ *"
                  icon="badge"
                  fieldKey="cnpj"
                  focusedField={focusedField}
                  setFocusedField={setFocusedField}
                  placeholder="XX.XXX.XXX/XXXX-XX"
                  value={cnpj}
                  onChangeText={setCnpj}
                  keyboardType="number-pad"
                />
                <FormField
                  label="Endereço *"
                  icon="location-on"
                  fieldKey="address"
                  focusedField={focusedField}
                  setFocusedField={setFocusedField}
                  placeholder="Endereço completo da sede"
                  value={address}
                  onChangeText={setAddress}
                />
              </>
            )}

            <FormField
              label="E-mail *"
              icon="email"
              fieldKey="email"
              focusedField={focusedField}
              setFocusedField={setFocusedField}
              placeholder="seu@email.com"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <FormField
              label="Senha *"
              icon="lock-outline"
              fieldKey="password"
              focusedField={focusedField}
              setFocusedField={setFocusedField}
              placeholder="••••••••"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              rightElement={
                <TouchableOpacity
                  style={styles.eyeIcon}
                  onPress={() => setShowPassword(!showPassword)}
                >
                  <MaterialIcons
                    name={showPassword ? 'visibility-off' : 'visibility'}
                    size={20}
                    color={COLORS.textMuted}
                  />
                </TouchableOpacity>
              }
            />

            <View style={{ marginBottom: 0 }}>
              <FormField
                label="Telefone *"
                icon="phone"
                fieldKey="phone"
                focusedField={focusedField}
                setFocusedField={setFocusedField}
                placeholder="(00) 00000-0000"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                maxLength={15}
              />
            </View>
          </View>

          <TouchableOpacity
            style={[styles.registerButton, loading && styles.disabledButton]}
            onPress={handleRegister}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <MaterialIcons
                  name="person-add"
                  size={20}
                  color="#fff"
                  style={styles.buttonIcon}
                />
                <Text style={styles.registerButtonText}>Cadastrar</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>ou</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity
            style={styles.loginButton}
            onPress={() => navigation.navigate('Login')}
            activeOpacity={0.85}
          >
            <Text style={styles.loginButtonText}>Já tem uma conta? Faça login</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flexContainer: {
    flex: 1,
  },
  topHeader: {
    backgroundColor: '#fff',
    paddingBottom: 15,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topHeaderText: {
    flex: 1,
    marginLeft: 14,
  },
  topHeaderSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  topHeaderTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  headerSpacer: {
    width: 40,
  },
  scrollContainer: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 15,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  cardSectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 14,
  },
  userTypeButtons: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: 12,
    padding: 4,
    marginBottom: 18,
  },
  userTypeButton: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userTypeButtonActive: {
    backgroundColor: COLORS.text,
  },
  userTypeIcon: {
    marginRight: 6,
  },
  userTypeButtonText: {
    color: COLORS.text,
    fontWeight: '600',
    fontSize: 14,
  },
  userTypeButtonTextActive: {
    color: '#fff',
  },
  profilePicContainer: {
    alignItems: 'center',
  },
  cameraIcon: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: COLORS.text,
    borderRadius: 16,
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  profilePicText: {
    marginTop: 8,
    color: COLORS.textMuted,
    fontSize: 13,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 6,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  inputContainerFocused: {
    borderColor: COLORS.primary,
    backgroundColor: '#fff',
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    minHeight: 46,
    color: COLORS.text,
    fontSize: 15,
    paddingVertical: 10,
  },
  eyeIcon: {
    padding: 6,
  },
  registerButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    height: 52,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  disabledButton: {
    backgroundColor: COLORS.primaryBorder,
  },
  buttonIcon: {
    marginRight: 8,
  },
  registerButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border,
  },
  dividerText: {
    width: 36,
    textAlign: 'center',
    color: COLORS.textMuted,
    fontSize: 13,
  },
  loginButton: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    borderRadius: 12,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginButtonText: {
    color: COLORS.primary,
    fontSize: 15,
    fontWeight: 'bold',
  },
});

export default RegisterScreen;
