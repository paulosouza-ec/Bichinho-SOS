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
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { authService, mediaService } from '../services/database';
import UserAvatar from '../components/UserAvatar';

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
  const insets = useSafeAreaInsets();

  const [user, setUser] = useState(null);
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  const [focusedField, setFocusedField] = useState(null);

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const [isNicknameAvailable, setIsNicknameAvailable] = useState(true);
  const [isCheckingNickname, setIsCheckingNickname] = useState(false);
  const debouncedNickname = useDebounce(nickname, 500);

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

  useFocusEffect(
    useCallback(() => {
      loadUserData();
    }, [loadUserData])
  );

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
    if (user) checkNickname();
  }, [debouncedNickname, user]);

  const handleUpdateProfilePicture = async () => {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permissionResult.granted) {
      Alert.alert('Permissão necessária', 'É preciso permitir o acesso à galeria para alterar a foto.');
      return;
    }

    const pickerResult = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (pickerResult.canceled) return;

    try {
      setIsUploadingPhoto(true);
      const file = pickerResult.assets[0];
      file.type = `image/${file.uri.split('.').pop()}`;

      const uploadResponse = await mediaService.uploadMedia(file);
      const updatedUser = await authService.updateUserProfile(user.id, {
        profile_pic: uploadResponse.media_url,
      });

      setUser((prevUser) => ({ ...prevUser, ...updatedUser }));
      Alert.alert('Sucesso', 'Foto de perfil atualizada!');
    } catch (error) {
      Alert.alert('Erro no Upload', error.message || 'Não foi possível enviar a foto.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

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
      const updatedUser = await authService.updateUserProfile(user.id, {
        name: name.trim(),
        nickname: nickname.trim(),
        phone: phone.trim(),
      });
      setUser(updatedUser);
      Alert.alert('Sucesso', 'Perfil atualizado com sucesso!');
      navigation.goBack();
    } catch (error) {
      Alert.alert('Erro', error.message);
    } finally {
      setIsSaving(false);
    }
  };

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
    setPasswordSectionVisible((prev) => !prev);
  };

  const renderNicknameStatus = () => {
    if (isCheckingNickname) return <ActivityIndicator size="small" color="#27ae60" />;
    if (nickname.toLowerCase() !== (user?.nickname || '').toLowerCase()) {
      return (
        <MaterialIcons
          name={isNicknameAvailable ? 'check-circle' : 'error'}
          size={20}
          color={isNicknameAvailable ? '#27ae60' : '#c0392b'}
        />
      );
    }
    return null;
  };

  const renderHeader = () => {
    const canOpenDrawer = typeof navigation.openDrawer === 'function';
    return (
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity
          onPress={() => (canOpenDrawer ? navigation.openDrawer() : navigation.goBack())}
          style={styles.headerNavButton}
          activeOpacity={0.8}
        >
          <MaterialIcons
            name={canOpenDrawer ? 'menu' : 'arrow-back'}
            size={22}
            color="#2c3e50"
          />
        </TouchableOpacity>

        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerSubtitle}>Sua conta</Text>
          <Text style={styles.headerTitle}>Editar Perfil</Text>
        </View>

        <View style={styles.headerRightSpacer} />
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.container}>
        {renderHeader()}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#27ae60" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {renderHeader()}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexContainer}
      >
        <ScrollView
          contentContainerStyle={styles.contentContainer}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.avatarCard}>
            <TouchableOpacity
              style={styles.avatarWrapper}
              onPress={handleUpdateProfilePicture}
              disabled={isUploadingPhoto}
              activeOpacity={0.85}
            >
              <UserAvatar uri={user?.profile_pic} size={92} />
              <View style={styles.cameraBadge}>
                {isUploadingPhoto ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <MaterialIcons name="camera-alt" size={16} color="#fff" />
                )}
              </View>
            </TouchableOpacity>
            <Text style={styles.avatarName} numberOfLines={1}>
              {name || user?.name || 'Usuário'}
            </Text>
            <Text style={styles.avatarHint}>Toque na foto para alterar sua imagem</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardSectionTitle}>Informações pessoais</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Nome completo *</Text>
              <View
                style={[
                  styles.inputContainer,
                  focusedField === 'name' && styles.inputContainerFocused,
                ]}
              >
                <MaterialIcons
                  name="person"
                  size={20}
                  color={focusedField === 'name' ? '#27ae60' : '#7f8c8d'}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="Seu nome completo"
                  placeholderTextColor="#95a5a6"
                  onFocus={() => setFocusedField('name')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Apelido *</Text>
              <View
                style={[
                  styles.inputContainer,
                  focusedField === 'nickname' && styles.inputContainerFocused,
                ]}
              >
                <MaterialIcons
                  name="alternate-email"
                  size={20}
                  color={focusedField === 'nickname' ? '#27ae60' : '#7f8c8d'}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  value={nickname}
                  onChangeText={setNickname}
                  placeholder="Seu nome de usuário"
                  placeholderTextColor="#95a5a6"
                  autoCapitalize="none"
                  onFocus={() => setFocusedField('nickname')}
                  onBlur={() => setFocusedField(null)}
                />
                <View style={styles.validationIcon}>{renderNicknameStatus()}</View>
              </View>
              {!isNicknameAvailable &&
                nickname.toLowerCase() !== (user?.nickname || '').toLowerCase() && (
                  <Text style={styles.errorText}>Este apelido já está em uso.</Text>
                )}
            </View>

            <View style={[styles.fieldGroup, { marginBottom: 0 }]}>
              <Text style={styles.fieldLabel}>Telefone (opcional)</Text>
              <View
                style={[
                  styles.inputContainer,
                  focusedField === 'phone' && styles.inputContainerFocused,
                ]}
              >
                <MaterialIcons
                  name="phone"
                  size={20}
                  color={focusedField === 'phone' ? '#27ae60' : '#7f8c8d'}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="(00) 00000-0000"
                  placeholderTextColor="#95a5a6"
                  keyboardType="phone-pad"
                  onFocus={() => setFocusedField('phone')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
            </View>
          </View>

          <View style={styles.card}>
            <TouchableOpacity
              style={styles.collapsibleHeader}
              onPress={togglePasswordSection}
              activeOpacity={0.8}
            >
              <View style={styles.collapsibleLeft}>
                <View style={styles.securityIconBadge}>
                  <MaterialIcons name="lock-outline" size={20} color="#2c3e50" />
                </View>
                <View>
                  <Text style={styles.collapsibleTitle}>Segurança e senha</Text>
                  <Text style={styles.collapsibleSubtitle}>Atualize sua senha de acesso</Text>
                </View>
              </View>
              <MaterialIcons
                name={passwordSectionVisible ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
                size={24}
                color="#576574"
              />
            </TouchableOpacity>

            {passwordSectionVisible && (
              <View style={styles.passwordSection}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Senha atual</Text>
                  <View
                    style={[
                      styles.inputContainer,
                      focusedField === 'currentPassword' && styles.inputContainerFocused,
                    ]}
                  >
                    <MaterialIcons
                      name="lock"
                      size={20}
                      color={focusedField === 'currentPassword' ? '#27ae60' : '#7f8c8d'}
                      style={styles.inputIcon}
                    />
                    <TextInput
                      style={styles.input}
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                      secureTextEntry
                      placeholder="Sua senha atual"
                      placeholderTextColor="#95a5a6"
                      onFocus={() => setFocusedField('currentPassword')}
                      onBlur={() => setFocusedField(null)}
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Nova senha</Text>
                  <View
                    style={[
                      styles.inputContainer,
                      focusedField === 'newPassword' && styles.inputContainerFocused,
                    ]}
                  >
                    <MaterialIcons
                      name="lock-outline"
                      size={20}
                      color={focusedField === 'newPassword' ? '#27ae60' : '#7f8c8d'}
                      style={styles.inputIcon}
                    />
                    <TextInput
                      style={styles.input}
                      value={newPassword}
                      onChangeText={setNewPassword}
                      secureTextEntry
                      placeholder="Mínimo de 6 caracteres"
                      placeholderTextColor="#95a5a6"
                      onFocus={() => setFocusedField('newPassword')}
                      onBlur={() => setFocusedField(null)}
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Confirmar nova senha</Text>
                  <View
                    style={[
                      styles.inputContainer,
                      focusedField === 'confirmPassword' && styles.inputContainerFocused,
                    ]}
                  >
                    <MaterialIcons
                      name="lock-outline"
                      size={20}
                      color={focusedField === 'confirmPassword' ? '#27ae60' : '#7f8c8d'}
                      style={styles.inputIcon}
                    />
                    <TextInput
                      style={styles.input}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry
                      placeholder="Repita a nova senha"
                      placeholderTextColor="#95a5a6"
                      onFocus={() => setFocusedField('confirmPassword')}
                      onBlur={() => setFocusedField(null)}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.changePasswordButton, isChangingPassword && styles.disabledButton]}
                  onPress={handleChangePassword}
                  disabled={isChangingPassword}
                  activeOpacity={0.85}
                >
                  {isChangingPassword ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.changePasswordButtonText}>Confirmar nova senha</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <TouchableOpacity
            style={[
              styles.saveButton,
              (isSaving || !isNicknameAvailable) && styles.disabledButton,
            ]}
            onPress={handleSave}
            disabled={isSaving || !isNicknameAvailable}
            activeOpacity={0.85}
          >
            {isSaving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <MaterialIcons
                  name="check-circle"
                  size={20}
                  color="#fff"
                  style={styles.saveIcon}
                />
                <Text style={styles.saveButtonText}>Salvar alterações</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  flexContainer: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    backgroundColor: '#fff',
    paddingBottom: 15,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  headerNavButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f0f2f5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleContainer: {
    flex: 1,
    marginLeft: 14,
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#7f8c8d',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  headerRightSpacer: {
    width: 40,
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
  },
  avatarCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 20,
    paddingHorizontal: 16,
    marginBottom: 15,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  avatarWrapper: {
    position: 'relative',
    marginBottom: 10,
  },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#2c3e50',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  avatarName: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 2,
  },
  avatarHint: {
    fontSize: 12,
    color: '#7f8c8d',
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
    color: '#2c3e50',
    marginBottom: 14,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#34495e',
    marginBottom: 6,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0f2f5',
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  inputContainerFocused: {
    borderColor: '#27ae60',
    backgroundColor: '#fff',
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    minHeight: 46,
    fontSize: 15,
    color: '#2c3e50',
    paddingVertical: 10,
  },
  validationIcon: {
    marginLeft: 8,
  },
  errorText: {
    color: '#c0392b',
    fontSize: 12,
    marginTop: 5,
    marginLeft: 4,
  },
  collapsibleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  collapsibleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  securityIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f0f2f5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  collapsibleTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  collapsibleSubtitle: {
    fontSize: 12,
    color: '#7f8c8d',
    marginTop: 1,
  },
  passwordSection: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#f0f2f5',
  },
  changePasswordButton: {
    backgroundColor: '#2c3e50',
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  changePasswordButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  saveButton: {
    backgroundColor: '#27ae60',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  saveIcon: {
    marginRight: 8,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  disabledButton: {
    backgroundColor: '#a5d6a7',
  },
});

export default EditProfileScreen;
