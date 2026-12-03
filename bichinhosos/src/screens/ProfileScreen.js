import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
  TextInput,
  RefreshControl,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { authService, reportService, mediaService } from '../services/database';
import ResolutionCard from '../components/ResolutionCard';
import UserAvatar from '../components/UserAvatar';
import moment from 'moment';
import 'moment/locale/pt-br';

moment.locale('pt-br');

const statusMap = {
  pending: { text: 'Pendente', color: '#f39c12' },
  seen: { text: 'Visualizado', color: '#3498db' },
  in_progress: { text: 'Em Andamento', color: '#9b59b6' },
  resolved: { text: 'Resolvido', color: '#2ecc71' },
  invalid: { text: 'Inválido', color: '#e74c3c' },
};

const ProfileScreen = ({ navigation, route }) => {
  const { userId } = route.params;
  const insets = useSafeAreaInsets();
  const isStackScreen = route.name === 'Profile';

  const [user, setUser] = useState(null);
  const [reports, setReports] = useState([]);
  const [achievements, setAchievements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bio, setBio] = useState('');
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [stats, setStats] = useState({ reportsCount: 0, likesReceived: 0, commentsCount: 0 });
  const [activeTab, setActiveTab] = useState('activity');

  const loadProfileData = useCallback(async (isRefresh = false) => {
    try {
      if (!isRefresh) setLoading(true);

      const [userData, reportsData, statsData, achievementsData] = await Promise.all([
        authService.getUserProfile(userId),
        reportService.getUserReports(userId),
        reportService.getUserStats(userId),
        reportService.getUserAchievements(userId),
      ]);

      setUser(userData);
      setBio(userData.bio || '');
      setReports(reportsData);
      setStats(statsData);
      setAchievements(achievementsData);
    } catch (error) {
      Alert.alert('Erro', error.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      loadProfileData(false);
    }, [loadProfileData])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    loadProfileData(true);
  };

  const deleteReport = (reportId) => {
    Alert.alert(
      'Confirmar exclusão',
      'Tem certeza que deseja excluir esta denúncia?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              await reportService.deleteReport(reportId, userId);
              setReports((prev) => prev.filter((r) => r.id !== reportId));
              setStats((prev) => ({
                ...prev,
                reportsCount: Math.max(0, prev.reportsCount - 1),
              }));
            } catch (error) {
              Alert.alert('Erro', error.message);
            }
          },
        },
      ]
    );
  };

  const updateBio = async () => {
    try {
      const updatedUser = await authService.updateUserProfile(userId, { bio });
      setUser((prevUser) => ({ ...prevUser, ...updatedUser }));
      setIsEditingBio(false);
      Alert.alert('Sucesso', 'Biografia atualizada com sucesso!');
    } catch (error) {
      Alert.alert('Erro', error.message);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Sair',
      'Você tem certeza que deseja sair da sua conta?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: async () => {
            await authService.logout();
            navigation.reset({
              index: 0,
              routes: [{ name: 'Login' }],
            });
          },
        },
      ]
    );
  };

  const handleUpdateProfilePicture = async () => {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permissionResult.granted === false) {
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
      setIsUploading(true);
      const file = pickerResult.assets[0];
      file.type = `image/${file.uri.split('.').pop()}`;

      const uploadResponse = await mediaService.uploadMedia(file);
      const updatedUser = await authService.updateUserProfile(userId, {
        profile_pic: uploadResponse.media_url,
      });

      setUser((prevUser) => ({ ...prevUser, ...updatedUser }));
      Alert.alert('Sucesso', 'Foto de perfil atualizada!');
    } catch (error) {
      console.error('Erro no upload:', error);
      Alert.alert('Erro no Upload', error.message);
    } finally {
      setIsUploading(false);
    }
  };

  const renderTopBar = () => (
    <View style={[styles.topHeader, { paddingTop: insets.top + 10 }]}>
      {isStackScreen ? (
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={22} color="#2c3e50" />
        </TouchableOpacity>
      ) : (
        <View style={styles.headerBadgeIcon}>
          <MaterialIcons name="pets" size={22} color="#27ae60" />
        </View>
      )}

      <View style={styles.topHeaderTextContainer}>
        <Text style={styles.topHeaderSubtitle}>Sua conta</Text>
        <Text style={styles.topHeaderTitle}>Meu Perfil</Text>
      </View>

      <TouchableOpacity onPress={handleLogout} style={styles.headerLogoutButton}>
        <MaterialIcons name="logout" size={20} color="#c0392b" />
      </TouchableOpacity>
    </View>
  );

  const renderProfileCard = () => (
    <View style={styles.profileCard}>
      <TouchableOpacity
        style={styles.avatarWrapper}
        onPress={handleUpdateProfilePicture}
        disabled={isUploading}
        activeOpacity={0.8}
      >
        <UserAvatar
          key={user?.profile_pic}
          uri={user?.profile_pic}
          size={96}
        />
        {isUploading ? (
          <View style={styles.uploadingIndicator}>
            <ActivityIndicator size="small" color="#fff" />
          </View>
        ) : (
          <View style={styles.editImageIcon}>
            <MaterialIcons name="camera-alt" size={16} color="#fff" />
          </View>
        )}
      </TouchableOpacity>

      <Text style={styles.userName}>{user?.name || 'Usuário'}</Text>
      {user?.nickname ? (
        <Text style={styles.userNickname}>@{user.nickname}</Text>
      ) : (
        <Text style={styles.userNickname}>{user?.email}</Text>
      )}

      <View style={styles.quickStatsRow}>
        <View style={styles.quickStatItem}>
          <Text style={styles.quickStatValue}>{stats.reportsCount}</Text>
          <Text style={styles.quickStatLabel}>Denúncias</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.quickStatItem}>
          <Text style={styles.quickStatValue}>{stats.likesReceived}</Text>
          <Text style={styles.quickStatLabel}>Curtidas</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.quickStatItem}>
          <Text style={styles.quickStatValue}>{stats.commentsCount}</Text>
          <Text style={styles.quickStatLabel}>Comentários</Text>
        </View>
      </View>
    </View>
  );

  const renderTabBar = () => {
    const tabs = [
      { key: 'activity', label: 'Atividade', icon: 'list-alt' },
      { key: 'achievements', label: 'Conquistas', icon: 'emoji-events' },
      { key: 'info', label: 'Informações', icon: 'person-outline' },
    ];

    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterContainer}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.filterChip, isActive && styles.activeFilterChip]}
              onPress={() => setActiveTab(tab.key)}
              activeOpacity={0.8}
            >
              <MaterialIcons
                name={tab.icon}
                size={16}
                color={isActive ? '#fff' : '#2c3e50'}
                style={styles.filterChipIcon}
              />
              <Text style={[styles.filterChipText, isActive && styles.activeFilterChipText]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  };

  const renderReportCard = (item) => {
    let thumbnailUrl = item.photo_uri;
    if (item.media_type === 'video' && item.photo_uri) {
      const parts = item.photo_uri.split('.');
      parts.pop();
      thumbnailUrl = parts.join('.') + '.jpg';
    }

    const statusInfo = statusMap[item.status] || { text: 'N/A', color: '#7f8c8d' };

    return (
      <TouchableOpacity
        key={item.id}
        style={styles.reportItem}
        onPress={() => navigation.navigate('ReportDetail', { report: item, user })}
        activeOpacity={0.85}
      >
        {thumbnailUrl && (
          <View style={styles.mediaPreview}>
            <Image source={{ uri: thumbnailUrl }} style={styles.previewImage} />
            {item.media_type === 'video' && (
              <View style={styles.playIconContainer}>
                <MaterialIcons name="play-circle-outline" size={42} color="#fff" />
              </View>
            )}
          </View>
        )}

        <View style={styles.reportContent}>
          <View style={styles.reportHeader}>
            <Text style={styles.reportTitle} numberOfLines={2}>{item.title}</Text>
            <View style={[styles.statusBadge, { backgroundColor: statusInfo.color }]}>
              <Text style={styles.statusBadgeText}>{statusInfo.text}</Text>
            </View>
          </View>

          <Text style={styles.reportDescription} numberOfLines={2}>
            {item.description}
          </Text>

          <ResolutionCard report={item} compact />

          <View style={styles.reportFooter}>
            <View style={styles.dateRow}>
              <MaterialIcons name="today" size={14} color="#7f8c8d" />
              <Text style={styles.reportDate}>{moment(item.created_at).format('DD/MM/YYYY')}</Text>
              {item.is_anonymous && (
                <>
                  <MaterialIcons
                    name="visibility-off"
                    size={14}
                    color="#7f8c8d"
                    style={{ marginLeft: 10 }}
                  />
                  <Text style={styles.reportDate}>Anônima</Text>
                </>
              )}
            </View>

            <View style={styles.reportActions}>
              <Text style={styles.viewButtonText}>Ver detalhes</Text>
              <TouchableOpacity
                style={styles.deleteIconButton}
                onPress={() => deleteReport(item.id)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialIcons name="delete-outline" size={18} color="#c0392b" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderTabContent = () => {
    if (activeTab === 'activity') {
      return (
        <View style={styles.contentSection}>
          <Text style={styles.sectionTitle}>Minhas Denúncias</Text>
          {reports.length > 0 ? (
            reports.map(renderReportCard)
          ) : (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconBadge}>
                <MaterialIcons name="campaign" size={32} color="#27ae60" />
              </View>
              <Text style={styles.emptyTitle}>Nenhuma denúncia ainda</Text>
              <Text style={styles.emptyText}>
                {user?.user_type === 'agency'
                  ? 'Agências acompanham e gerenciam denúncias pelo Painel da Agência.'
                  : 'Suas denúncias registradas aparecerão aqui para acompanhamento.'}
              </Text>
              {user?.user_type !== 'agency' && (
                <TouchableOpacity
                  style={styles.createButton}
                  onPress={() => navigation.navigate('Report', { user })}
                >
                  <MaterialIcons name="add" size={18} color="#fff" style={{ marginRight: 6 }} />
                  <Text style={styles.createButtonText}>Criar primeira denúncia</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      );
    }

    if (activeTab === 'achievements') {
      return (
        <View style={styles.contentSection}>
          <Text style={styles.sectionTitle}>Suas Conquistas</Text>
          <View style={styles.achievementsGrid}>
            {achievements.map((item) => (
              <View key={item.id} style={[styles.badgeCard, !item.earned && styles.badgeLocked]}>
                <View style={[styles.badgeIconCircle, item.earned && styles.badgeIconCircleEarned]}>
                  <MaterialIcons
                    name={item.icon}
                    size={26}
                    color={item.earned ? '#27ae60' : '#95a5a6'}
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
        </View>
      );
    }

    return (
      <View style={styles.contentSection}>
        <Text style={styles.sectionTitle}>Sobre você</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoCardHeader}>
            <Text style={[styles.infoCardTitle, { marginBottom: 0 }]}>Biografia</Text>
            {!isEditingBio && (
              <TouchableOpacity style={styles.editChip} onPress={() => setIsEditingBio(true)}>
                <MaterialIcons name="edit" size={14} color="#2c3e50" />
                <Text style={styles.editChipText}>Editar</Text>
              </TouchableOpacity>
            )}
          </View>

          {isEditingBio ? (
            <View>
              <TextInput
                style={styles.bioInput}
                value={bio}
                onChangeText={setBio}
                multiline
                placeholder="Escreva algo sobre você..."
                placeholderTextColor="#95a5a6"
                maxLength={200}
              />
              <View style={styles.bioButtons}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => {
                    setIsEditingBio(false);
                    setBio(user?.bio || '');
                  }}
                >
                  <Text style={styles.cancelButtonText}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveButton} onPress={updateBio}>
                  <Text style={styles.saveButtonText}>Salvar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <Text style={styles.bioText}>
              {user?.bio || 'Nenhuma biografia adicionada ainda.'}
            </Text>
          )}
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoCardTitle}>Detalhes da conta</Text>
          <View style={styles.detailRow}>
            <MaterialIcons name="email" size={18} color="#27ae60" />
            <Text style={styles.detailText}>{user?.email || 'Não informado'}</Text>
          </View>
          {user?.nickname && (
            <View style={[styles.detailRow, { marginBottom: 0 }]}>
              <MaterialIcons name="alternate-email" size={18} color="#27ae60" />
              <Text style={styles.detailText}>{user.nickname}</Text>
            </View>
          )}
        </View>
      </View>
    );
  };

  if (loading && !user) {
    return (
      <View style={styles.container}>
        {renderTopBar()}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#27ae60" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {renderTopBar()}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 16 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={['#27ae60']} />
        }
      >
        {renderProfileCard()}
        {renderTabBar()}
        {renderTabContent()}

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.85}>
          <MaterialIcons name="logout" size={20} color="#c0392b" />
          <Text style={styles.logoutButtonText}>Sair da Conta</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topHeader: {
    backgroundColor: '#fff',
    paddingBottom: 15,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f0f2f5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBadgeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#eafaf1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topHeaderTextContainer: {
    flex: 1,
    marginLeft: 14,
  },
  topHeaderSubtitle: {
    fontSize: 13,
    color: '#7f8c8d',
  },
  topHeaderTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  headerLogoutButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fdecea',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCard: {
    backgroundColor: '#fff',
    marginHorizontal: 20,
    marginTop: 20,
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  avatarWrapper: {
    marginBottom: 12,
  },
  editImageIcon: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: '#2c3e50',
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  uploadingIndicator: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(44, 62, 80, 0.55)',
    borderRadius: 48,
  },
  userName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  userNickname: {
    fontSize: 14,
    color: '#7f8c8d',
    marginTop: 2,
  },
  quickStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    width: '100%',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  quickStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  quickStatValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#27ae60',
  },
  quickStatLabel: {
    fontSize: 12,
    color: '#7f8c8d',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#f0f0f0',
  },
  filterContainer: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 6,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingVertical: 8,
    paddingHorizontal: 15,
    borderRadius: 20,
    marginRight: 10,
    elevation: 1,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  activeFilterChip: {
    backgroundColor: '#2c3e50',
    borderColor: '#2c3e50',
  },
  filterChipIcon: {
    marginRight: 6,
  },
  filterChipText: {
    color: '#2c3e50',
    fontWeight: '600',
    fontSize: 13,
  },
  activeFilterChipText: {
    color: '#fff',
  },
  contentSection: {
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 12,
  },
  reportItem: {
    backgroundColor: '#fff',
    marginBottom: 15,
    borderRadius: 12,
    elevation: 2,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  mediaPreview: {
    width: '100%',
    height: 140,
    backgroundColor: '#e0e0e0',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  playIconContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  reportContent: {
    padding: 14,
  },
  reportHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  reportTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2c3e50',
    flex: 1,
    marginRight: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  statusBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  reportDescription: {
    fontSize: 14,
    color: '#555',
    lineHeight: 20,
    marginBottom: 10,
  },
  reportFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    paddingTop: 10,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  reportDate: {
    fontSize: 12,
    color: '#7f8c8d',
    marginLeft: 5,
  },
  reportActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  viewButtonText: {
    color: '#27ae60',
    fontWeight: 'bold',
    fontSize: 13,
    marginRight: 12,
  },
  deleteIconButton: {
    backgroundColor: '#fdecea',
    padding: 6,
    borderRadius: 16,
  },
  emptyCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 28,
    alignItems: 'center',
    elevation: 2,
  },
  emptyIconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#eafaf1',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 4,
  },
  emptyText: {
    color: '#7f8c8d',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 18,
    lineHeight: 20,
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#27ae60',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  createButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  achievementsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  badgeCard: {
    width: '48%',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    marginBottom: 14,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  badgeLocked: {
    opacity: 0.72,
  },
  badgeIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#f0f2f5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  badgeIconCircleEarned: {
    backgroundColor: '#eafaf1',
  },
  badgeName: {
    fontWeight: 'bold',
    fontSize: 14,
    color: '#2c3e50',
    textAlign: 'center',
  },
  badgeDescription: {
    fontSize: 12,
    color: '#7f8c8d',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 16,
  },
  badgePill: {
    marginTop: 10,
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#f0f2f5',
  },
  badgePillEarned: {
    backgroundColor: '#eafaf1',
  },
  badgePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#7f8c8d',
  },
  badgePillTextEarned: {
    color: '#27ae60',
  },
  infoCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  infoCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  infoCardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 8,
  },
  editChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0f2f5',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
  },
  editChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2c3e50',
    marginLeft: 4,
  },
  bioText: {
    fontSize: 14,
    color: '#555',
    lineHeight: 20,
  },
  bioInput: {
    borderWidth: 1.5,
    borderColor: '#27ae60',
    borderRadius: 12,
    padding: 12,
    backgroundColor: '#f0f2f5',
    color: '#2c3e50',
    minHeight: 96,
    textAlignVertical: 'top',
    marginBottom: 12,
    fontSize: 14,
  },
  bioButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  cancelButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#f0f2f5',
    marginRight: 10,
  },
  cancelButtonText: {
    color: '#2c3e50',
    fontWeight: '600',
  },
  saveButton: {
    backgroundColor: '#27ae60',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  saveButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  detailText: {
    fontSize: 14,
    color: '#34495e',
    marginLeft: 10,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 20,
    marginTop: 6,
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#f5c6cb',
    elevation: 1,
  },
  logoutButtonText: {
    color: '#c0392b',
    marginLeft: 8,
    fontSize: 15,
    fontWeight: 'bold',
  },
});

export default ProfileScreen;
