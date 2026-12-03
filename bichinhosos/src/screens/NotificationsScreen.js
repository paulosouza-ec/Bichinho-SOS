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
  new_report: { name: 'campaign', color: '#e67e22' },
  report_status: { name: 'update', color: '#27ae60' },
  report_comment: { name: 'comment', color: '#3498db' },
  comment_reply: { name: 'reply', color: '#9b59b6' },
  assigned_report_comment: { name: 'chat', color: '#2980b9' },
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
        return { name: 'cancel', color: '#e74c3c' };
      }
      if (item.data?.status === 'resolved') {
        return { name: 'check-circle', color: '#27ae60' };
      }
    }
    return TYPE_ICONS[item.type] || { name: 'notifications', color: '#27ae60' };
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
          <MaterialIcons name="arrow-back" size={22} color="#2c3e50" />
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
        <ActivityIndicator size="large" color="#27ae60" style={{ marginTop: 40 }} />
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
              colors={['#27ae60']}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <MaterialIcons name="notifications-none" size={48} color="#bdc3c7" />
              <Text style={styles.emptyText}>Nenhuma notificação por enquanto.</Text>
            </View>
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f0f2f5' },
  header: {
    backgroundColor: '#fff',
    paddingBottom: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#e9ecef',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#f4f6f8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#2c3e50',
  },
  markAllBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  markAllText: {
    color: '#27ae60',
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
    borderLeftColor: '#27ae60',
    backgroundColor: '#f8fff9',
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
    color: '#2c3e50',
    flex: 1,
  },
  unreadTitle: {
    fontWeight: '700',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#27ae60',
    marginLeft: 8,
  },
  bodyText: {
    fontSize: 13,
    color: '#576574',
    marginTop: 3,
    lineHeight: 18,
  },
  timeText: {
    fontSize: 11,
    color: '#95a5a6',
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
    color: '#7f8c8d',
  },
});

export default NotificationsScreen;
