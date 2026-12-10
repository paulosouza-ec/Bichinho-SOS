import { COLORS } from '../theme/colors';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { REPORT_STATUS_MAP } from '../constants/reportOptions';

const GUIDE_STEPS = [
  {
    step: '1',
    icon: 'add-a-photo',
    color: COLORS.primary,
    bgColor: COLORS.primarySoft,
    title: 'Registre uma denúncia',
    description:
      'No Feed, toque em "Nova denúncia". Preencha título, descrição, localização, categoria e nível de urgência. Você pode anexar foto ou vídeo e optar pelo envio anônimo.',
  },
  {
    step: '2',
    icon: 'manage-search',
    color: COLORS.secondary,
    bgColor: COLORS.secondarySoft,
    title: 'Busque e filtre ocorrências',
    description:
      'Use a lupa no topo do Feed para pesquisar por palavra-chave ou toque em "Filtrar" para selecionar categoria, urgência e status das denúncias.',
  },
  {
    step: '3',
    icon: 'forum',
    color: COLORS.purple,
    bgColor: COLORS.purpleSoft,
    title: 'Acompanhe e interaja',
    description:
      'Toque em qualquer denúncia para abrir os detalhes, curtir, enviar comentários e acompanhar as atualizações feitas pelas organizações responsáveis.',
  },
  {
    step: '4',
    icon: 'emoji-events',
    color: COLORS.warm,
    bgColor: COLORS.warningSoft,
    title: 'Notificações e conquistas',
    description:
      'Acompanhe alertas no sino do Feed ou ative notificações push em Configurações. Sua participação desbloqueia medalhas na tela Conquistas.',
  },
];

const STATUS_DESCRIPTIONS = [
  { key: 'pending', description: 'Denúncia registrada e aguardando análise.' },
  { key: 'seen', description: 'Ocorrência já visualizada por uma organização.' },
  { key: 'in_progress', description: 'Atendimento ou resgate em andamento.' },
  { key: 'resolved', description: 'Caso concluído pela equipe responsável.' },
  { key: 'invalid', description: 'Relato marcado como inválido ou duplicado.' },
];

const TIPS = [
  'Em casos graves, marque a urgência Alta e informe pontos de referência claros do local.',
  'Se preferir não se identificar publicamente, ative a opção de denúncia anônima ao enviar.',
  'Você pode atualizar nome, apelido, foto e senha a qualquer momento em Editar Perfil.',
];

const HowToUseScreen = ({ navigation }) => {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroCard}>
          <View style={styles.heroIconCircle}>
            <MaterialIcons name="pets" size={28} color={COLORS.primary} />
          </View>
          <View style={styles.heroTextBox}>
            <Text style={styles.heroTitle}>Guia rápido do Bichinho-SOS</Text>
            <Text style={styles.heroSubtitle}>
              Aprenda como denunciar situações de risco, acompanhar resgates e colaborar com a comunidade.
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Passo a passo</Text>
        {GUIDE_STEPS.map((item) => (
          <View key={item.step} style={styles.stepCard}>
            <View style={[styles.stepIconBox, { backgroundColor: item.bgColor }]}>
              <MaterialIcons name={item.icon} size={24} color={item.color} />
            </View>
            <View style={styles.stepContent}>
              <Text style={styles.stepLabel}>Passo {item.step}</Text>
              <Text style={styles.stepTitle}>{item.title}</Text>
              <Text style={styles.stepDescription}>{item.description}</Text>
            </View>
          </View>
        ))}

        <Text style={styles.sectionTitle}>Significado dos status</Text>
        <View style={styles.card}>
          {STATUS_DESCRIPTIONS.map((item, index) => {
            const statusInfo = REPORT_STATUS_MAP[item.key];
            if (!statusInfo) return null;
            return (
              <View key={item.key}>
                <View style={styles.statusRow}>
                  <View style={[styles.statusBadge, { backgroundColor: statusInfo.color }]}>
                    <Text style={styles.statusBadgeText}>{statusInfo.text}</Text>
                  </View>
                  <Text style={styles.statusDescription}>{item.description}</Text>
                </View>
                {index < STATUS_DESCRIPTIONS.length - 1 && <View style={styles.divider} />}
              </View>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>Boas práticas</Text>
        <View style={styles.card}>
          {TIPS.map((tip, index) => (
            <View key={index} style={[styles.tipRow, index < TIPS.length - 1 && styles.tipSpacing]}>
              <MaterialIcons name="check-circle" size={18} color={COLORS.primary} style={styles.tipIcon} />
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <TouchableOpacity
          style={styles.ctaButton}
          onPress={() => navigation.navigate('Início')}
          activeOpacity={0.85}
        >
          <MaterialIcons name="home" size={20} color="#fff" style={styles.ctaIcon} />
          <Text style={styles.ctaButtonText}>Ir para o Início</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 24,
  },
  heroCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  heroIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  heroTextBox: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  heroSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4,
    lineHeight: 18,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 10,
    marginTop: 4,
  },
  stepCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  stepIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  stepContent: {
    flex: 1,
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  stepTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: COLORS.text,
    marginTop: 2,
    marginBottom: 4,
  },
  stepDescription: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    marginBottom: 18,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  statusBadge: {
    minWidth: 106,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    alignItems: 'center',
    marginRight: 12,
  },
  statusBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  statusDescription: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.background,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  tipSpacing: {
    marginBottom: 12,
  },
  tipIcon: {
    marginRight: 10,
    marginTop: 2,
  },
  tipText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 19,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  ctaButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  ctaIcon: {
    marginRight: 8,
  },
  ctaButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
  },
});

export default HowToUseScreen;
