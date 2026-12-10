import { COLORS } from '../theme/colors';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { authService, reportService } from '../services/database';

const AchievementsScreen = ({ route }) => {
  const paramUser = route?.params?.user;
  const [achievements, setAchievements] = useState([]);
  const [stats, setStats] = useState({ reportsCount: 0, likesReceived: 0, commentsCount: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAchievements = useCallback(async (isRefresh = false) => {
    try {
      if (!isRefresh) setLoading(true);
      const currentUser = paramUser || (await authService.getCurrentUser());
      if (!currentUser?.id) return;

      const [achievementsData, statsData] = await Promise.all([
        reportService.getUserAchievements(currentUser.id),
        reportService.getUserStats(currentUser.id),
      ]);

      setAchievements(achievementsData || []);
      setStats(statsData || { reportsCount: 0, likesReceived: 0, commentsCount: 0 });
    } catch (error) {
      Alert.alert('Erro', error.message || 'Não foi possível carregar suas conquistas.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [paramUser]);

  useFocusEffect(
    useCallback(() => {
      loadAchievements(false);
    }, [loadAchievements])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    loadAchievements(true);
  };

  const totalCount = achievements.length;
  const earnedCount = achievements.filter((item) => item.earned).length;
  const progressPercent = totalCount > 0 ? Math.round((earnedCount / totalCount) * 100) : 0;

  if (loading && !refreshing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[COLORS.primary]} />
      }
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.summaryCard}>
        <View style={styles.summaryHeader}>
          <View style={styles.trophyCircle}>
            <MaterialIcons name="emoji-events" size={28} color={COLORS.primary} />
          </View>
          <View style={styles.summaryTextBox}>
            <Text style={styles.summaryTitle}>Progresso na Comunidade</Text>
            <Text style={styles.summarySubtitle}>
              {earnedCount} de {totalCount} conquistas desbloqueadas ({progressPercent}%)
            </Text>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{stats.reportsCount}</Text>
            <Text style={styles.statLabel}>Denúncias</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{stats.likesReceived}</Text>
            <Text style={styles.statLabel}>Curtidas</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{stats.commentsCount}</Text>
            <Text style={styles.statLabel}>Comentários</Text>
          </View>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Todas as Conquistas</Text>

      <View style={styles.grid}>
        {achievements.map((item) => (
          <View key={item.id} style={[styles.badgeCard, !item.earned && styles.badgeLocked]}>
            <View style={[styles.badgeIconCircle, item.earned && styles.badgeIconCircleEarned]}>
              <MaterialIcons
                name={item.icon || 'emoji-events'}
                size={26}
                color={item.earned ? COLORS.primary : COLORS.textMuted}
              />
            </View>
            <Text style={styles.badgeName}>{item.name}</Text>
            <Text style={styles.badgeDescription}>{item.description}</Text>
            <View style={[styles.badgePill, item.earned && styles.badgePillEarned]}>
              <Text style={[styles.badgePillText, item.earned && styles.badgePillTextEarned]}>
                {item.earned ? 'Desbloqueada' : 'Bloqueada'}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 16, paddingBottom: 32 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  summaryCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  trophyCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  summaryTextBox: { flex: 1 },
  summaryTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  summarySubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  progressTrack: {
    height: 8,
    backgroundColor: COLORS.border,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 16,
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 4,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.background,
    paddingTop: 12,
  },
  statItem: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: 'bold', color: COLORS.text },
  statLabel: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: COLORS.border },
  sectionTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  badgeCard: {
    width: '48%',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    marginBottom: 12,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  badgeLocked: {
    opacity: 0.72,
  },
  badgeIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  badgeIconCircleEarned: {
    backgroundColor: COLORS.primarySoft,
  },
  badgeName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 4,
  },
  badgeDescription: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: 10,
  },
  badgePill: {
    backgroundColor: COLORS.background,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgePillEarned: {
    backgroundColor: COLORS.primarySoft,
  },
  badgePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  badgePillTextEarned: {
    color: COLORS.primary,
  },
});

export default AchievementsScreen;
