import { COLORS } from '../theme/colors';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Image,
  TextInput,
  ScrollView,
} from 'react-native';
import { reportService, notificationService } from '../services/database';
import {
  REPORT_STATUS_MAP,
  getCategoryInfo,
  getUrgencyInfo,
} from '../constants/reportOptions';
import ReportBadges from '../components/ReportBadges';
import FilterModal from '../components/FilterModal';
import ResolutionCard from '../components/ResolutionCard';
import UserAvatar from '../components/UserAvatar';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import moment from 'moment';
import 'moment/locale/pt-br';

moment.locale('pt-br');

const HomeScreen = ({ navigation, route }) => {
  const [reports, setReports] = useState([]);
  const [popularReports, setPopularReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  const [activeFilter, setActiveFilter] = useState({ type: 'all', value: null });
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedUrgency, setSelectedUrgency] = useState(null);
  const [filterModalVisible, setFilterModalVisible] = useState(false);

  const { user } = route.params;
  const insets = useSafeAreaInsets();

  const loadReports = useCallback(async () => {
    try {
      !refreshing && setLoading(true);

      const params = {};
      switch (activeFilter.type) {
        case 'my':
          params.userId = user.id;
          break;
        case 'anonymous':
          params.filter = 'anonymous';
          break;
        case 'resolved':
          params.status = 'resolved';
          break;
      }
      if (selectedCategory) {
        params.category = selectedCategory;
      }
      if (selectedUrgency) {
        params.urgency = selectedUrgency;
      }
      if (searchQuery) {
        params.searchTerm = searchQuery;
      }

      const [reportsData, popularData] = await Promise.all([
        reportService.getReports(params),
        searchQuery ? [] : reportService.getPopularReports(),
      ]);

      setReports(reportsData);
      setPopularReports(popularData);

      notificationService
        .getNotifications()
        .then((res) => setUnreadCount(res.unreadCount || 0))
        .catch(() => {});
    } catch (error) {
      console.error('Erro ao carregar denúncias:', error);
      Alert.alert('Erro', error.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeFilter, selectedCategory, selectedUrgency, refreshing, searchQuery, user.id]);

  useFocusEffect(
    useCallback(() => {
      loadReports();
    }, [loadReports])
  );

  const handleRefresh = () => {
    setRefreshing(true);
  };

  const handleSearchSubmit = () => {
    loadReports();
  };

  const toggleSearch = () => {
    if (searchVisible && searchQuery) {
      setSearchQuery('');
    }
    setSearchVisible(!searchVisible);
  };

  const ReportCard = ({ item, isHorizontal }) => {
    let thumbnailUrl = item.photo_uri;
    if (item.media_type === 'video' && item.photo_uri) {
      const parts = item.photo_uri.split('.');
      parts.pop();
      thumbnailUrl = parts.join('.') + '.jpg';
    }

    const statusInfo = REPORT_STATUS_MAP[item.status] || { text: 'N/A', color: COLORS.textMuted };

    return (
      <TouchableOpacity
        style={[
          styles.reportItem,
          isHorizontal && styles.horizontalReportItem,
        ]}
        onPress={() => navigation.navigate('ReportDetail', { report: item, user })}
        activeOpacity={0.85}
      >
        {thumbnailUrl && (
          <View style={styles.mediaPreview}>
            <Image source={{ uri: thumbnailUrl }} style={styles.previewImage} />
            {item.media_type === 'video' && (
              <View style={styles.playIconContainer}>
                <MaterialIcons name="play-circle-outline" size={48} color="#fff" />
              </View>
            )}
          </View>
        )}

        <View style={styles.reportContent}>
          <View style={styles.reportHeader}>
            <Text style={styles.reportTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <View style={[styles.statusBadge, { backgroundColor: statusInfo.color }]}>
              <Text style={styles.statusBadgeText}>{statusInfo.text}</Text>
            </View>
          </View>

          <ReportBadges category={item.category} urgency={item.urgency} />

          {item.status === 'in_progress' && item.agency_name && (
            <View style={styles.agencyInfo}>
              <MaterialIcons name="security" size={14} color={COLORS.text} />
              <Text style={styles.agencyNameText} numberOfLines={1}>
                Caso sendo tratado por: {item.agency_name}
              </Text>
            </View>
          )}

          <Text style={styles.reportDescription} numberOfLines={2}>
            {item.description}
          </Text>

          <ResolutionCard report={item} compact />

          {!!item.location && (
            <View style={styles.locationRow}>
              <MaterialIcons name="location-on" size={14} color={COLORS.primary} />
              <Text style={styles.locationText} numberOfLines={1}>
                {item.location}
              </Text>
            </View>
          )}

          <View style={styles.reportFooter}>
            <View style={styles.authorRow}>
              <MaterialIcons
                name={item.is_anonymous ? 'visibility-off' : 'person-outline'}
                size={14}
                color={COLORS.textMuted}
              />
              <Text style={styles.reportAuthor} numberOfLines={1}>
                {item.is_anonymous
                  ? item.is_owner
                    ? 'Anônimo (Você)'
                    : 'Anônimo'
                  : item.user_name || 'Usuário'}
              </Text>
            </View>

            <View style={styles.reportStats}>
              <MaterialIcons name="comment" size={14} color={COLORS.textMuted} />
              <Text style={styles.statText}>{item.comments_count || 0}</Text>
              <MaterialIcons name="favorite" size={14} color={COLORS.textMuted} style={{ marginLeft: 10 }} />
              <Text style={styles.statText}>{item.likes_count || 0}</Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const FilterChips = () => {
    const filters = [
      { label: 'Todas', type: 'all', icon: 'apps' },
      { label: 'Minhas', type: 'my', icon: 'person' },
      { label: 'Anônimas', type: 'anonymous', icon: 'visibility-off' },
      { label: 'Resolvidas', type: 'resolved', icon: 'check-circle' },
    ];

    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterContainer}
      >
        {filters.map((filter) => {
          const isActive = activeFilter.type === filter.type;
          return (
            <TouchableOpacity
              key={filter.type}
              style={[styles.filterChip, isActive && styles.activeFilterChip]}
              onPress={() => setActiveFilter(filter)}
              activeOpacity={0.8}
            >
              <MaterialIcons
                name={filter.icon}
                size={15}
                color={isActive ? '#fff' : COLORS.text}
                style={styles.filterChipIcon}
              />
              <Text style={[styles.filterChipText, isActive && styles.activeFilterChipText]}>
                {filter.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  };

  const activeModalFilterCount = (selectedCategory ? 1 : 0) + (selectedUrgency ? 1 : 0);
  const activeCategoryInfo = selectedCategory ? getCategoryInfo(selectedCategory) : null;
  const activeUrgencyInfo = selectedUrgency ? getUrgencyInfo(selectedUrgency) : null;

  return (
    <View style={styles.container}>
      {/* Cabeçalho unificado */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerLeft}>
          {navigation.openDrawer && (
            <TouchableOpacity
              onPress={() => navigation.openDrawer()}
              style={styles.menuButton}
              activeOpacity={0.8}
            >
              <MaterialIcons name="menu" size={22} color={COLORS.text} />
            </TouchableOpacity>
          )}
          <View style={styles.headerTextWrapper}>
            <Text style={styles.greetingText}>Olá,</Text>
            <Text style={styles.userNameText} numberOfLines={1}>
              {user.name || 'Usuário'}
            </Text>
          </View>
        </View>

        <View style={styles.headerIconsContainer}>
          <TouchableOpacity
            onPress={() => navigation.navigate('Notifications', { user })}
            style={styles.iconButton}
            activeOpacity={0.8}
          >
            <MaterialIcons name="notifications-none" size={22} color={COLORS.text} />
            {unreadCount > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={toggleSearch}
            style={[styles.iconButton, searchVisible && styles.iconButtonActive]}
            activeOpacity={0.8}
          >
            <MaterialIcons
              name={searchVisible ? 'close' : 'search'}
              size={22}
              color={searchVisible ? '#fff' : COLORS.text}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate('Profile', { userId: user.id })}
            activeOpacity={0.8}
          >
            <UserAvatar uri={user.profile_pic} size={40} />
          </TouchableOpacity>
        </View>
      </View>

      {searchVisible && (
        <View style={styles.searchBarContainer}>
          <View style={styles.searchInputContainer}>
            <MaterialIcons name="search" size={20} color={COLORS.primary} />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar por palavra-chave..."
              placeholderTextColor={COLORS.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={handleSearchSubmit}
              returnKeyType="search"
              autoFocus
            />
            {!!searchQuery && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <MaterialIcons name="cancel" size={18} color={COLORS.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 84 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[COLORS.primary]} />
          }
        >
          {popularReports.length > 0 && !searchQuery && (
            <View>
              <Text style={styles.sectionTitle}>Populares na Comunidade</Text>
              <FlatList
                horizontal
                data={popularReports}
                renderItem={({ item }) => <ReportCard item={item} isHorizontal />}
                keyExtractor={(item) => item.id.toString()}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 6 }}
              />
            </View>
          )}

          {!searchQuery && <FilterChips />}

          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>
              {searchQuery ? `Resultados para "${searchQuery}"` : 'Denúncias Recentes'}
            </Text>
            <TouchableOpacity
              style={[
                styles.filterTriggerButton,
                activeModalFilterCount > 0 && styles.filterTriggerButtonActive,
              ]}
              onPress={() => setFilterModalVisible(true)}
              activeOpacity={0.8}
            >
              <MaterialIcons
                name="tune"
                size={16}
                color={activeModalFilterCount > 0 ? '#fff' : COLORS.text}
              />
              <Text
                style={[
                  styles.filterTriggerText,
                  activeModalFilterCount > 0 && styles.filterTriggerTextActive,
                ]}
              >
                {activeModalFilterCount > 0 ? `Filtros (${activeModalFilterCount})` : 'Filtrar'}
              </Text>
            </TouchableOpacity>
          </View>

          {activeModalFilterCount > 0 && (
            <View style={styles.activeFiltersRow}>
              {activeCategoryInfo && (
                <TouchableOpacity
                  style={styles.activeFilterPill}
                  onPress={() => setSelectedCategory(null)}
                >
                  <Text style={styles.activeFilterPillText}>{activeCategoryInfo.label}</Text>
                  <MaterialIcons name="close" size={14} color={COLORS.text} />
                </TouchableOpacity>
              )}
              {activeUrgencyInfo && (
                <TouchableOpacity
                  style={styles.activeFilterPill}
                  onPress={() => setSelectedUrgency(null)}
                >
                  <Text style={styles.activeFilterPillText}>
                    Urgência: {activeUrgencyInfo.label}
                  </Text>
                  <MaterialIcons name="close" size={14} color={COLORS.text} />
                </TouchableOpacity>
              )}
            </View>
          )}

          {reports.length > 0 ? (
            <View style={{ paddingHorizontal: 20 }}>
              {reports.map((item) => (
                <ReportCard key={item.id} item={item} isHorizontal={false} />
              ))}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconBadge}>
                <MaterialIcons
                  name={searchQuery ? 'search-off' : 'pets'}
                  size={30}
                  color={COLORS.primary}
                />
              </View>
              <Text style={styles.emptyTitle}>Nenhuma denúncia encontrada</Text>
              <Text style={styles.emptyText}>
                {searchQuery
                  ? 'Tente buscar com outras palavras-chave.'
                  : 'Seja o primeiro a registrar uma ocorrência na sua região.'}
              </Text>
              {!searchQuery && (selectedCategory || selectedUrgency) ? (
                <TouchableOpacity
                  style={styles.emptyActionButton}
                  onPress={() => {
                    setSelectedCategory(null);
                    setSelectedUrgency(null);
                    setActiveFilter({ type: 'all', value: null });
                  }}
                >
                  <MaterialIcons name="filter-list" size={18} color="#fff" style={{ marginRight: 6 }} />
                  <Text style={styles.emptyActionButtonText}>Limpar filtros</Text>
                </TouchableOpacity>
              ) : (
                !searchQuery && (
                  <TouchableOpacity
                    style={styles.emptyActionButton}
                    onPress={() => navigation.navigate('Report', { user })}
                  >
                    <MaterialIcons name="add" size={18} color="#fff" style={{ marginRight: 6 }} />
                    <Text style={styles.emptyActionButtonText}>Nova denúncia</Text>
                  </TouchableOpacity>
                )
              )}
            </View>
          )}
        </ScrollView>
      )}

      <TouchableOpacity
        style={[styles.addButton, { bottom: Math.max(insets.bottom, 12) + 12 }]}
        onPress={() => navigation.navigate('Report', { user })}
        activeOpacity={0.85}
      >
        <MaterialIcons name="add" size={28} color="#fff" />
      </TouchableOpacity>

      <FilterModal
        visible={filterModalVisible}
        onClose={() => setFilterModalVisible(false)}
        category={selectedCategory}
        urgency={selectedUrgency}
        onApply={({ category, urgency }) => {
          setSelectedCategory(category);
          setSelectedUrgency(urgency);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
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
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerTextWrapper: {
    flex: 1,
  },
  greetingText: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  userNameText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  headerIconsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  iconButtonActive: {
    backgroundColor: COLORS.text,
  },
  notificationBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.dangerAccent,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  notificationBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  searchBarContainer: {
    backgroundColor: '#fff',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    height: 44,
    marginLeft: 10,
    fontSize: 15,
    color: COLORS.text,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginTop: 18,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text,
    marginHorizontal: 20,
    marginTop: 20,
    marginBottom: 12,
  },
  sectionTitleInline: {
    marginHorizontal: 0,
    marginTop: 0,
    marginBottom: 0,
    flex: 1,
    marginRight: 12,
  },
  filterTriggerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterTriggerButtonActive: {
    backgroundColor: COLORS.text,
    borderColor: COLORS.text,
  },
  filterTriggerText: {
    marginLeft: 5,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  filterTriggerTextActive: {
    color: '#fff',
  },
  activeFiltersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    marginBottom: 12,
    gap: 8,
  },
  activeFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.border,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    gap: 5,
  },
  activeFilterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  filterContainer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 4,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    marginRight: 10,
    elevation: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  activeFilterChip: {
    backgroundColor: COLORS.text,
    borderColor: COLORS.text,
  },
  filterChipIcon: {
    marginRight: 6,
  },
  filterChipText: {
    color: COLORS.text,
    fontWeight: '600',
    fontSize: 13,
  },
  activeFilterChipText: {
    color: '#fff',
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
  horizontalReportItem: {
    width: 280,
    marginRight: 15,
  },
  mediaPreview: {
    width: '100%',
    height: 150,
    backgroundColor: COLORS.border,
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
    color: COLORS.text,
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
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: 8,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  locationText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginLeft: 4,
    flex: 1,
  },
  reportFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.background,
    paddingTop: 10,
    marginTop: 2,
  },
  agencyInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.border,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginBottom: 8,
  },
  agencyNameText: {
    marginLeft: 6,
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text,
    flex: 1,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  reportAuthor: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginLeft: 5,
  },
  reportStats: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginLeft: 4,
  },
  addButton: {
    position: 'absolute',
    right: 22,
    backgroundColor: COLORS.text,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
  },
  emptyCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginHorizontal: 20,
    padding: 28,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  emptyIconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 4,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.text,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 12,
    marginTop: 16,
  },
  emptyActionButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
});

export default HomeScreen;
