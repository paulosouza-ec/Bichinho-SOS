import React, { useState, useCallback, useEffect } from 'react';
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
  ScrollView
} from 'react-native';
import { reportService, notificationService } from '../services/database';
import { MaterialIcons, FontAwesome5 } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import moment from 'moment';
import 'moment/locale/pt-br';
import {
  REPORT_STATUS_MAP,
  getCategoryInfo,
  getUrgencyInfo,
} from '../constants/reportOptions';
import ReportBadges from '../components/ReportBadges';
import FilterModal from '../components/FilterModal';
import ResolutionCard from '../components/ResolutionCard';
import UserAvatar from '../components/UserAvatar';

moment.locale('pt-br');

const statusMap = REPORT_STATUS_MAP;

// Componente para os cards de estatísticas
const StatCard = ({ icon, title, value, color }) => (
  <View style={styles.statCard}>
    <FontAwesome5 name={icon} size={24} color={color} />
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statTitle}>{title}</Text>
  </View>
);

const AgencyHomeScreen = ({ navigation, route }) => {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { user } = route.params;

  const [stats, setStats] = useState({
    pending: 0,
    inProgress: 0,
    resolved: 0,
    highUrgency: 0,
    myCases: 0,
  });
  const [onlyMyCases, setOnlyMyCases] = useState(false);
  const [activeStatusFilter, setActiveStatusFilter] = useState(null);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState(null);
  const [activeUrgencyFilter, setActiveUrgencyFilter] = useState(null);
  const [sortByPriority, setSortByPriority] = useState(true);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  
  // --- NOVO: State para controlar a visibilidade da busca ---
  const [searchVisible, setSearchVisible] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const insets = useSafeAreaInsets();

  const loadData = useCallback(async () => {
    try {
      if (!refreshing) {
        setLoading(true);
      }
      const [reportsData, statsData] = await Promise.all([
        reportService.getReports({
          assignedAgencyId: onlyMyCases ? user.id : undefined,
          status: activeStatusFilter,
          category: activeCategoryFilter,
          urgency: activeUrgencyFilter,
          searchTerm,
          sort: sortByPriority ? 'priority' : 'recent',
        }),
        reportService.getAgencyStats()
      ]);
      setReports(reportsData);
      setStats(statsData);

      notificationService
        .getNotifications()
        .then((res) => setUnreadCount(res.unreadCount || 0))
        .catch(() => {});
    } catch (error) {
      Alert.alert('Erro', error.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    onlyMyCases,
    user.id,
    activeStatusFilter,
    activeCategoryFilter,
    activeUrgencyFilter,
    sortByPriority,
    searchTerm,
    refreshing,
  ]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleRefresh = () => {
    setRefreshing(true);
  };
  
  const handleSearch = () => {
    loadData();
  };

  const renderReport = ({ item }) => {
    let thumbnailUrl = item.photo_uri;
    if (item.media_type === 'video' && item.photo_uri) {
      const parts = item.photo_uri.split('.');
      parts.pop();
      thumbnailUrl = parts.join('.') + '.jpg';
    }

    return (
      <TouchableOpacity
        style={styles.reportItem}
        onPress={() => navigation.navigate('ReportDetail', { report: item, user: user })}
      >
        {item.photo_uri && (
          <View style={styles.mediaPreview}>
            <Image
              source={{ uri: thumbnailUrl }}
              style={styles.previewImage}
            />
            {item.media_type === 'video' && (
              <View style={styles.playIconContainer}>
                <MaterialIcons name="play-circle-outline" size={48} color="rgba(255, 255, 255, 0.85)" />
              </View>
            )}
          </View>
        )}
        <View style={styles.reportContent}>
          <View style={styles.reportHeader}>
            <Text style={styles.reportTitle} numberOfLines={2}>{item.title}</Text>
            <View style={[styles.statusBadge, { backgroundColor: statusMap[item.status]?.color || '#7f8c8d' }]}>
              <Text style={styles.statusBadgeText}>{statusMap[item.status]?.text || 'N/A'}</Text>
            </View>
          </View>

          <ReportBadges category={item.category} urgency={item.urgency} />

          <Text style={styles.reportDescription} numberOfLines={3}>
            {item.description}
          </Text>

          <ResolutionCard report={item} compact />

          {!!item.location && (
            <View style={styles.locationRow}>
              <MaterialIcons name="location-on" size={14} color="#27ae60" />
              <Text style={styles.locationText} numberOfLines={1}>
                {item.location}
              </Text>
            </View>
          )}

          <View style={styles.reportFooter}>
            <Text style={styles.authorText}>
              <MaterialIcons name="person" size={12} color="#888" /> {item.is_anonymous ? 'Anônimo' : (item.user_name || 'Usuário')}
            </Text>
            <Text style={styles.reportDate}>
              <MaterialIcons name="today" size={12} color="#888" /> {moment(item.created_at).format('DD/MM/YY')}
            </Text>
            <Text style={styles.reportDate}>
              <MaterialIcons name="comment" size={12} color="#888" /> {item.comments_count || 0}
            </Text>
            <Text style={styles.reportDate}>
              <MaterialIcons name="favorite" size={12} color="#888" /> {item.likes_count || 0}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };
  
  const clearAllFilters = () => {
    setOnlyMyCases(false);
    setActiveStatusFilter(null);
    setActiveCategoryFilter(null);
    setActiveUrgencyFilter(null);
  };

  const activeFiltersCount =
    (onlyMyCases ? 1 : 0) +
    (activeStatusFilter ? 1 : 0) +
    (activeCategoryFilter ? 1 : 0) +
    (activeUrgencyFilter ? 1 : 0);
  const hasActiveFilters = activeFiltersCount > 0;

  const statusOptions = Object.keys(statusMap).map((key) => ({
    key,
    label: statusMap[key].text,
  }));

  const activeCategoryInfo = activeCategoryFilter ? getCategoryInfo(activeCategoryFilter) : null;
  const activeUrgencyInfo = activeUrgencyFilter ? getUrgencyInfo(activeUrgencyFilter) : null;

  const ListHeader = () => (
    <>
      <View style={styles.statsContainer}>
        <StatCard icon="exclamation-circle" title="Pendentes" value={stats.pending} color="#f39c12" />
        <StatCard icon="tasks" title="Em Andamento" value={stats.inProgress} color="#9b59b6" />
        <StatCard icon="check-circle" title="Resolvidas" value={stats.resolved} color="#2ecc71" />
      </View>

      {stats.highUrgency > 0 && (
        <TouchableOpacity
          style={[
            styles.priorityBanner,
            activeUrgencyFilter === 'high' && styles.priorityBannerActive,
          ]}
          onPress={() =>
            setActiveUrgencyFilter(activeUrgencyFilter === 'high' ? null : 'high')
          }
          activeOpacity={0.85}
        >
          <View style={styles.priorityBannerLeft}>
            <View style={styles.priorityDot} />
            <Text style={styles.priorityBannerTitle}>
              {stats.highUrgency}{' '}
              {stats.highUrgency === 1
                ? 'caso de alta urgência em aberto'
                : 'casos de alta urgência em aberto'}
            </Text>
          </View>
          <Text style={styles.priorityBannerAction}>
            {activeUrgencyFilter === 'high' ? 'Limpar' : 'Ver críticos'}
          </Text>
        </TouchableOpacity>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickFiltersRow}
      >
        <TouchableOpacity
          style={[styles.quickFilterChip, !onlyMyCases && styles.quickFilterChipActive]}
          onPress={() => setOnlyMyCases(false)}
          activeOpacity={0.8}
        >
          <MaterialIcons
            name="apps"
            size={15}
            color={!onlyMyCases ? '#fff' : '#2c3e50'}
            style={styles.quickFilterIcon}
          />
          <Text style={[styles.quickFilterText, !onlyMyCases && styles.quickFilterTextActive]}>
            Todos os casos
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.quickFilterChip, onlyMyCases && styles.quickFilterChipActive]}
          onPress={() => setOnlyMyCases((prev) => !prev)}
          activeOpacity={0.8}
        >
          <MaterialIcons
            name="assignment-ind"
            size={15}
            color={onlyMyCases ? '#fff' : '#2c3e50'}
            style={styles.quickFilterIcon}
          />
          <Text style={[styles.quickFilterText, onlyMyCases && styles.quickFilterTextActive]}>
            {stats.myCases > 0
              ? `Casos assumidos por mim (${stats.myCases})`
              : 'Casos assumidos por mim'}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.toolbarRow}>
        <View style={styles.toolbarLeft}>
          <Text style={styles.sectionTitle}>Ocorrências</Text>
          <TouchableOpacity
            style={[styles.sortChip, sortByPriority && styles.sortChipActive]}
            onPress={() => setSortByPriority((prev) => !prev)}
            activeOpacity={0.8}
          >
            <MaterialIcons
              name="swap-vert"
              size={14}
              color={sortByPriority ? '#fff' : '#2c3e50'}
              style={{ marginRight: 4 }}
            />
            <Text style={[styles.sortChipText, sortByPriority && styles.sortChipTextActive]}>
              {sortByPriority ? 'Prioridade' : 'Recentes'}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.filterTriggerButton, hasActiveFilters && styles.filterTriggerButtonActive]}
          onPress={() => setFilterModalVisible(true)}
          activeOpacity={0.8}
        >
          <MaterialIcons
            name="tune"
            size={16}
            color={hasActiveFilters ? '#fff' : '#2c3e50'}
          />
          <Text style={[styles.filterTriggerText, hasActiveFilters && styles.filterTriggerTextActive]}>
            {hasActiveFilters ? `Filtros (${activeFiltersCount})` : 'Filtrar'}
          </Text>
        </TouchableOpacity>
      </View>

      {hasActiveFilters && (
        <View style={styles.activeFiltersRow}>
          {onlyMyCases && (
            <TouchableOpacity
              style={styles.activeFilterPill}
              onPress={() => setOnlyMyCases(false)}
            >
              <Text style={styles.activeFilterPillText}>Assumidos por mim</Text>
              <MaterialIcons name="close" size={14} color="#2c3e50" />
            </TouchableOpacity>
          )}
          {activeStatusFilter && (
            <TouchableOpacity
              style={styles.activeFilterPill}
              onPress={() => setActiveStatusFilter(null)}
            >
              <Text style={styles.activeFilterPillText}>
                {statusMap[activeStatusFilter]?.text || activeStatusFilter}
              </Text>
              <MaterialIcons name="close" size={14} color="#2c3e50" />
            </TouchableOpacity>
          )}
          {activeCategoryInfo && (
            <TouchableOpacity
              style={styles.activeFilterPill}
              onPress={() => setActiveCategoryFilter(null)}
            >
              <Text style={styles.activeFilterPillText}>{activeCategoryInfo.label}</Text>
              <MaterialIcons name="close" size={14} color="#2c3e50" />
            </TouchableOpacity>
          )}
          {activeUrgencyInfo && (
            <TouchableOpacity
              style={styles.activeFilterPill}
              onPress={() => setActiveUrgencyFilter(null)}
            >
              <Text style={styles.activeFilterPillText}>
                Urgência: {activeUrgencyInfo.label}
              </Text>
              <MaterialIcons name="close" size={14} color="#2c3e50" />
            </TouchableOpacity>
          )}
        </View>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      {/* --- NOVO HEADER PERSONALIZADO --- */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <View>
              <Text style={styles.greetingText}>Painel da Agência</Text>
              <Text style={styles.userNameText}>{user.name || 'Organização'}</Text>
          </View>
          <View style={styles.headerIconsContainer}>
              <TouchableOpacity
                onPress={() => navigation.navigate('Map', { user })}
                style={styles.iconButton}
              >
                  <MaterialIcons name="map" size={25} color="#2c3e50" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => navigation.navigate('Notifications', { user })}
                style={styles.iconButton}
              >
                  <MaterialIcons name="notifications-none" size={26} color="#2c3e50" />
                  {unreadCount > 0 && (
                    <View style={styles.notificationBadge}>
                      <Text style={styles.notificationBadgeText}>
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </Text>
                    </View>
                  )}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSearchVisible(!searchVisible)} style={styles.iconButton}>
                  <MaterialIcons name={searchVisible ? "close" : "search"} size={26} color="#2c3e50" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => navigation.navigate('Profile', { userId: user.id })}>
                  <UserAvatar uri={user.profile_pic} size={42} />
              </TouchableOpacity>
          </View>
      </View>

      {/* --- NOVA BARRA DE BUSCA --- */}
      {searchVisible && (
          <View style={styles.searchBarContainer}>
              <View style={styles.searchInputContainer}>
                  <MaterialIcons name="search" size={22} color="#888" />
                  <TextInput
                      style={styles.searchInput}
                      placeholder="Buscar por palavra-chave..."
                      placeholderTextColor="#888"
                      value={searchTerm}
                      onChangeText={setSearchTerm}
                      onSubmitEditing={handleSearch}
                      returnKeyType="search"
                  />
              </View>
          </View>
      )}

      {loading && !refreshing ? (
        <ActivityIndicator size="large" color="#27ae60" style={{ marginTop: 50 }}/>
      ) : (
        <FlatList
          data={reports}
          renderItem={renderReport}
          keyExtractor={item => item.id.toString()}
          contentContainerStyle={{ paddingHorizontal: 15 }}
          ListHeaderComponent={ListHeader}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={['#27ae60']} />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>Nenhuma denúncia encontrada para os filtros selecionados.</Text>
              {hasActiveFilters && (
                <TouchableOpacity style={styles.clearFiltersButton} onPress={clearAllFilters}>
                  <Text style={styles.clearFiltersButtonText}>Limpar filtros</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}

      <FilterModal
        visible={filterModalVisible}
        onClose={() => setFilterModalVisible(false)}
        category={activeCategoryFilter}
        urgency={activeUrgencyFilter}
        status={activeStatusFilter}
        sortByPriority={sortByPriority}
        statusOptions={statusOptions}
        showSort
        onApply={({ category, urgency, status, sortByPriority: nextSort }) => {
          setActiveCategoryFilter(category);
          setActiveUrgencyFilter(urgency);
          setActiveStatusFilter(status);
          setSortByPriority(nextSort);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f0f2f5' },
    // --- NOVOS ESTILOS DE HEADER ---
    header: {
      backgroundColor: '#fff',
      paddingBottom: 15,
      paddingHorizontal: 20,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: '#eee'
    },
    greetingText: {
      fontSize: 16,
      color: '#7f8c8d',
    },
    userNameText: {
      fontSize: 22,
      fontWeight: 'bold',
      color: '#2c3e50',
    },
    headerIconsContainer: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    iconButton: {
      marginRight: 15,
      position: 'relative',
    },
    notificationBadge: {
      position: 'absolute',
      top: -4,
      right: -5,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: '#e74c3c',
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
      padding: 10,
      paddingHorizontal: 20,
      borderBottomWidth: 1,
      borderBottomColor: '#eee'
    },
    searchInputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#f0f2f5',
      borderRadius: 12,
      paddingHorizontal: 15,
    },
    searchInput: {
      flex: 1,
      height: 45,
      marginLeft: 10,
      fontSize: 16,
      color: '#333'
    },
    // --- FIM DOS ESTILOS DE HEADER ---
    statsContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 15,
    },
    statCard: {
        flex: 1,
        alignItems: 'center',
        backgroundColor: '#fff',
        borderRadius: 10,
        padding: 15,
        marginHorizontal: 5,
        elevation: 2,
    },
    statValue: {
        fontSize: 22,
        fontWeight: 'bold',
        marginTop: 5,
    },
    statTitle: {
        fontSize: 12,
        color: '#666',
        marginTop: 2,
    },
    priorityBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: '#fff',
      borderWidth: 1,
      borderColor: '#f5b7b1',
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 11,
      marginBottom: 14,
    },
    priorityBannerActive: {
      backgroundColor: '#fdecea',
      borderColor: '#e74c3c',
    },
    priorityBannerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: 8,
    },
    priorityDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: '#e74c3c',
      marginRight: 9,
    },
    priorityBannerTitle: {
      fontSize: 13,
      fontWeight: '600',
      color: '#2c3e50',
      flex: 1,
    },
    priorityBannerAction: {
      fontSize: 12,
      fontWeight: '700',
      color: '#c0392b',
    },
    quickFiltersRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: 12,
      gap: 8,
    },
    quickFilterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#fff',
      borderWidth: 1,
      borderColor: '#dee2e6',
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 20,
    },
    quickFilterChipActive: {
      backgroundColor: '#27ae60',
      borderColor: '#27ae60',
    },
    quickFilterIcon: {
      marginRight: 6,
    },
    quickFilterText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#2c3e50',
    },
    quickFilterTextActive: {
      color: '#fff',
    },
    toolbarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    toolbarLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      color: '#2c3e50',
    },
    sortChip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#fff',
      borderWidth: 1,
      borderColor: '#dee2e6',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 16,
    },
    sortChipActive: {
      backgroundColor: '#2c3e50',
      borderColor: '#2c3e50',
    },
    sortChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#2c3e50',
    },
    sortChipTextActive: {
      color: '#fff',
    },
    filterTriggerButton: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#fff',
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: '#dee2e6',
    },
    filterTriggerButtonActive: {
      backgroundColor: '#2c3e50',
      borderColor: '#2c3e50',
    },
    filterTriggerText: {
      marginLeft: 5,
      fontSize: 12,
      fontWeight: '600',
      color: '#2c3e50',
    },
    filterTriggerTextActive: {
      color: '#fff',
    },
    activeFiltersRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: 12,
      gap: 8,
    },
    activeFilterPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#e2e6ea',
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: 14,
      gap: 5,
    },
    activeFilterPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#2c3e50',
    },
    reportItem: {
      backgroundColor: '#fff',
      marginBottom: 15,
      borderRadius: 12,
      elevation: 2,
      overflow: 'hidden',
    },
    mediaPreview: {
      width: '100%',
      height: 200,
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
    },
    reportContent: {
      padding: 15,
    },
    reportHeader: { 
      flexDirection: 'row', 
      justifyContent: 'space-between', 
      alignItems: 'flex-start', 
      marginBottom: 8 
    },
    reportTitle: { fontSize: 16, fontWeight: 'bold', color: '#2c3e50', flex: 1, marginRight: 10 },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 10,
    },
    statusBadgeText: {
      color: '#fff',
      fontSize: 10,
      fontWeight: 'bold',
    },
    locationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 10,
    },
    locationText: {
      fontSize: 12,
      color: '#7f8c8d',
      marginLeft: 4,
      flex: 1,
    },
    reportDescription: { fontSize: 14, color: '#555', lineHeight: 20, marginBottom: 12 },
    reportFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderTopWidth: 1,
        borderTopColor: '#f0f0f0',
        paddingTop: 10,
    },
    authorText: {
        fontSize: 12,
        color: '#888',
        flex: 1,
    },
    reportDate: { 
        fontSize: 12, 
        color: '#888',
        marginLeft: 10,
    },

    agencyInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ecf0f1',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 6,
    marginBottom: 8,
  },
  agencyNameText: {
    marginLeft: 6,
    fontSize: 12,
    fontWeight: '500',
    color: '#34495e',
  },

    emptyContainer: { alignItems: 'center', marginTop: 50, padding: 20 },
    emptyText: { color: '#666', fontSize: 16, textAlign: 'center' },
    clearFiltersButton: {
      marginTop: 14,
      backgroundColor: '#2c3e50',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 10,
    },
    clearFiltersButtonText: {
      color: '#fff',
      fontSize: 13,
      fontWeight: '600',
    },
});

export default AgencyHomeScreen;