import { COLORS } from '../theme/colors';
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authService } from '../services/database';

const PasswordField = ({
  label,
  fieldKey,
  focusedField,
  setFocusedField,
  showPassword,
  onToggleShow,
  ...inputProps
}) => {
  const isFocused = focusedField === fieldKey;

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputContainer, isFocused && styles.inputContainerFocused]}>
        <MaterialIcons
          name="lock-outline"
          size={20}
          color={isFocused ? COLORS.primary : COLORS.textMuted}
          style={styles.inputIcon}
        />
        <TextInput
          style={styles.input}
          placeholderTextColor={COLORS.textMuted}
          secureTextEntry={!showPassword}
          onFocus={() => setFocusedField(fieldKey)}
          onBlur={() => setFocusedField(null)}
          {...inputProps}
        />
        <TouchableOpacity style={styles.eyeIcon} onPress={onToggleShow}>
          <MaterialIcons
            name={showPassword ? 'visibility-off' : 'visibility'}
            size={20}
            color={COLORS.textMuted}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const ResetPasswordScreen = ({ route, navigation }) => {
  const insets = useSafeAreaInsets();
  const { email } = route.params;

  const [step, setStep] = useState(1); // 1: verificar código, 2: definir nova senha
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleVerifyCode = async () => {
    if (code.length !== 6) {
      Alert.alert('Erro', 'O código deve ter 6 dígitos.');
      return;
    }
    setLoading(true);
    try {
      await authService.verifyResetCode({ email, code });
      setStep(2);
    } catch (error) {
      Alert.alert('Erro', error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!newPassword.trim() || !confirmPassword.trim()) {
      Alert.alert('Erro', 'Por favor, preencha os campos de senha.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Erro', 'As senhas não coincidem.');
      return;
    }
    setLoading(true);
    try {
      await authService.resetPassword({ email, code, newPassword });
      Alert.alert(
        'Sucesso!',
        'Sua senha foi redefinida. Por favor, faça login com sua nova senha.',
        [{ text: 'OK', onPress: () => navigation.navigate('Login') }]
      );
    } catch (error) {
      Alert.alert('Erro', error.message);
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
          <Text style={styles.topHeaderSubtitle}>Etapa {step} de 2</Text>
          <Text style={styles.topHeaderTitle}>Redefinir Senha</Text>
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
          {/* Indicador de etapas */}
          <View style={styles.stepsRow}>
            <View style={[styles.stepChip, step === 1 && styles.stepChipActive]}>
              <Text style={[styles.stepChipText, step === 1 && styles.stepChipTextActive]}>
                1. Código
              </Text>
            </View>
            <View style={styles.stepConnector} />
            <View style={[styles.stepChip, step === 2 && styles.stepChipActive]}>
              <Text style={[styles.stepChipText, step === 2 && styles.stepChipTextActive]}>
                2. Nova senha
              </Text>
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.iconBadge}>
              <MaterialIcons
                name={step === 1 ? 'mark-email-read' : 'verified-user'}
                size={32}
                color={COLORS.primary}
              />
            </View>

            {step === 1 ? (
              <>
                <Text style={styles.title}>Verificar código</Text>
                <Text style={styles.subtitle}>
                  Um código foi enviado para {email}. Insira-o abaixo para continuar.
                </Text>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Código de verificação</Text>
                  <View
                    style={[
                      styles.inputContainer,
                      focusedField === 'code' && styles.inputContainerFocused,
                    ]}
                  >
                    <TextInput
                      placeholder="000000"
                      placeholderTextColor={COLORS.textMuted}
                      value={code}
                      onChangeText={setCode}
                      keyboardType="number-pad"
                      maxLength={6}
                      textAlign="center"
                      style={[styles.input, styles.codeInput]}
                      onFocus={() => setFocusedField('code')}
                      onBlur={() => setFocusedField(null)}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.button, loading && styles.disabledButton]}
                  onPress={handleVerifyCode}
                  disabled={loading}
                  activeOpacity={0.85}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <MaterialIcons
                        name="check-circle"
                        size={18}
                        color="#fff"
                        style={styles.buttonIcon}
                      />
                      <Text style={styles.buttonText}>Verificar código</Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.title}>Defina sua nova senha</Text>
                <Text style={styles.subtitle}>
                  Código verificado com sucesso! Agora, crie uma nova senha segura.
                </Text>

                <PasswordField
                  label="Nova senha"
                  fieldKey="newPassword"
                  focusedField={focusedField}
                  setFocusedField={setFocusedField}
                  showPassword={showNewPassword}
                  onToggleShow={() => setShowNewPassword(!showNewPassword)}
                  placeholder="••••••••"
                  value={newPassword}
                  onChangeText={setNewPassword}
                />

                <PasswordField
                  label="Confirmar nova senha"
                  fieldKey="confirmPassword"
                  focusedField={focusedField}
                  setFocusedField={setFocusedField}
                  showPassword={showConfirmPassword}
                  onToggleShow={() => setShowConfirmPassword(!showConfirmPassword)}
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                />

                <TouchableOpacity
                  style={[styles.button, loading && styles.disabledButton]}
                  onPress={handleResetPassword}
                  disabled={loading}
                  activeOpacity={0.85}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <MaterialIcons
                        name="lock-reset"
                        size={18}
                        color="#fff"
                        style={styles.buttonIcon}
                      />
                      <Text style={styles.buttonText}>Redefinir senha</Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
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
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  stepChip: {
    backgroundColor: '#fff',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stepChipActive: {
    backgroundColor: COLORS.text,
    borderColor: COLORS.text,
  },
  stepChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  stepChipTextActive: {
    color: '#fff',
  },
  stepConnector: {
    width: 24,
    height: 1.5,
    backgroundColor: COLORS.border,
    marginHorizontal: 8,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  iconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
  },
  fieldGroup: {
    marginBottom: 16,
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
  codeInput: {
    fontSize: 22,
    fontWeight: 'bold',
    letterSpacing: 10,
    minHeight: 54,
  },
  eyeIcon: {
    padding: 6,
  },
  button: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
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
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default ResetPasswordScreen;
