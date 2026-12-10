import { COLORS } from '../theme/colors';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import moment from 'moment';
import 'moment/locale/pt-br';
import { notificationService, reportService } from '../services/database';

moment.locale('pt-br');

const TYPE_ICONS = {
  new_report: { name: 'campaign', color: COLORS.warningAccent },
  report_status: { name: 'update', color: COLORS.primary },
  report_comment: { name: 'comment', color: COLORS.secondary },
  comment_reply: { name: 'reply', color: COLORS.purple },
  assigned_report_comment: { name: 'chat', color: COLORS.secondary },
};

const NotificationsScreen = ({ navigation, route }) => {
  const { user } = route.params;
  const insets = useSafeAreaInsets();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadNotifications = useCallback(async (isRefresh = false) => {
    try {
      if (!isRefresh) setLoading(true);
      const data = await notificationService.getNotifications();
      setNotifications(data.notifications || []);
    } catch (error) {
      Alert.alert('Erro', error.message || 'Não foi possível carregar notificações.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadNotifications(false);
    }, [loadNotifications])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    loadNotifications(true);
  };

  const handleMarkAllAsRead = async () => {
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) =>
        prev.map((item) => ({ ...item, read_at: item.read_at || new Date().toISOString() }))
      );
    } catch (error) {
      Alert.alert('Erro', error.message);
    }
  };

  const handleOpenNotification = async (item) => {
    try {
      if (!item.read_at) {
        await notificationService.markAsRead(item.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n))
        );
      }

      if (item.report_id) {
        const report = await reportService.getReportById(item.report_id);
        navigation.navigate('ReportDetail', { report, user });
      }
    } catch (error) {
      Alert.alert('Aviso', error.message || 'Não foi possível abrir a denúncia.');
    }
  };

  const getNotificationIcon = (item) => {
    if (item.type === 'report_status') {
      if (item.data?.status === 'invalid') {
        return { name: 'cancel', color: COLORS.dangerAccent };
      }
      if (item.data?.status === 'resolved') {
        return { name: 'check-circle', color: COLORS.primary };
      }
    }
    return TYPE_ICONS[item.type] || { name: 'notifications', color: COLORS.primary };
  };

  const renderItem = ({ item }) => {
    const iconInfo = getNotificationIcon(item);
    const isUnread = !item.read_at;

    return (
      <TouchableOpacity
        style={[styles.card, isUnread && styles.unreadCard]}
        onPress={() => handleOpenNotification(item)}
        activeOpacity={0.8}
      >
        <View style={[styles.iconBox, { backgroundColor: `${iconInfo.color}18` }]}>
          <MaterialIcons name={iconInfo.name} size={22} color={iconInfo.color} />
        </View>
        <View style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <Text style={[styles.title, isUnread && styles.unreadTitle]} numberOfLines={1}>
              {item.title}
            </Text>
            {isUnread && <View style={styles.unreadDot} />}
          </View>
          <Text style={styles.bodyText} numberOfLines={4}>
            {item.body}
          </Text>
          <Text style={styles.timeText}>{moment(item.created_at).fromNow()}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const hasUnread = notifications.some((n) => !n.read_at);

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notificações</Text>
        {hasUnread ? (
          <TouchableOpacity onPress={handleMarkAllAsRead} style={styles.markAllBtn}>
            <Text style={styles.markAllText}>Ler todas</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 64 }} />
        )}
      </View>

      {loading && !refreshing ? (
        <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[COLORS.primary]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <MaterialIcons name="notifications-none" size={48} color={COLORS.border} />
              <Text style={styles.emptyText}>Nenhuma notificação por enquanto.</Text>
            </View>
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    backgroundColor: '#fff',
    paddingBottom: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  markAllBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  markAllText: {
    color: COLORS.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  listContent: {
    padding: 14,
    flexGrow: 1,
  },
  card: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    alignItems: 'flex-start',
  },
  unreadCard: {
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  cardBody: { flex: 1 },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
    flex: 1,
  },
  unreadTitle: {
    fontWeight: '700',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    marginLeft: 8,
  },
  bodyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 18,
  },
  timeText: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 6,
  },
  emptyBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 80,
  },
  emptyText: {
    marginTop: 10,
    fontSize: 15,
    color: COLORS.textMuted,
  },
});

export default NotificationsScreen;
