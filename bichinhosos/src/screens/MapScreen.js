import { COLORS } from '../theme/colors';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { reportService } from '../services/database';
import { REPORT_STATUS_MAP } from '../constants/reportOptions';
import LeafletMap from '../components/LeafletMap';
import FilterModal from '../components/FilterModal';
import ReportBadges from '../components/ReportBadges';
import {
  calculateDistanceKm,
  DEFAULT_MAP_CENTER,
  formatDistance,
  getCurrentCoordinates,
  getMarkerColor,
  hasValidCoordinates,
  openInExternalMaps,
} from '../utils/location';

const QUICK_FILTERS = [
  { key: 'all', label: 'Todos', icon: 'apps' },
  { key: 'open', label: 'Em aberto', icon: 'warning' },
  { key: 'high', label: 'Alta urgência', icon: 'priority-high' },
  { key: 'resolved', label: 'Resolvidos', icon: 'check-circle' },
];

const LEGEND_ITEMS = [
  { label: 'Alta', color: COLORS.dangerAccent },
  { label: 'Média', color: COLORS.warningAccent },
  { label: 'Baixa', color: COLORS.secondary },
  { label: 'Resolvido', color: COLORS.primary },
];

const MapScreen = ({ navigation, route }) => {
  const user = route?.params?.user;
  const isStackScreen = route?.name === 'Map';
  const insets = useSafeAreaInsets();

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [quickFilter, setQuickFilter] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedUrgency, setSelectedUrgency] = useState(null);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [focusLocation, setFocusLocation] = useState(null);
  const focusReport = route?.params?.focusReport;

  const loadMapReports = useCallback(async () => {
    try {
      setLoading(true);
      const params = { hasCoordinates: true };
      if (selectedCategory) params.category = selectedCategory;
      if (selectedUrgency) params.urgency = selectedUrgency;
      if (quickFilter === 'resolved') params.status = 'resolved';
      if (quickFilter === 'high' && !selectedUrgency) params.urgency = 'high';

      const data = await reportService.getReports(params);
      const filtered = (data || []).filter((item) => {
        if (!hasValidCoordinates(item)) return false;
        if (quickFilter === 'open') {
          return item.status === 'pending' || item.status === 'in_progress';
        }
        return true;
      });

      let reportsToShow = filtered;
      if (hasValidCoordinates(focusReport)) {
        const matchingReport = filtered.find(
          (item) => String(item.id) === String(focusReport.id)
        );
        const reportToFocus = matchingReport || focusReport;
        if (!matchingReport) reportsToShow = [...filtered, reportToFocus];
        setSelectedReportId(reportToFocus.id);
        setFocusLocation({
          latitude: Number(reportToFocus.latitude),
          longitude: Number(reportToFocus.longitude),
          zoom: 16,
          ts: Date.now(),
        });
      }
      setReports(reportsToShow);
    } catch (error) {
      Alert.alert('Erro', error.message || 'Não foi possível carregar as ocorrências no mapa.');
    } finally {
      setLoading(false);
    }
  }, [focusReport, quickFilter, selectedCategory, selectedUrgency]);

  useFocusEffect(
    useCallback(() => {
      loadMapReports();
      Location.getForegroundPermissionsAsync()
        .then(async ({ status }) => {
          if (status === 'granted') {
            const pos = await Location.getLastKnownPositionAsync();
            if (pos?.coords) {
              setUserLocation({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              });
            }
          }
        })
        .catch(() => {});
    }, [loadMapReports])
  );

  const handleCenterOnUser = async () => {
    try {
      setLocating(true);
      const coords = await getCurrentCoordinates();
      setUserLocation(coords);
      setFocusLocation({ ...coords, zoom: 15, ts: Date.now() });
    } catch (error) {
      Alert.alert('Localização', error.message);
    } finally {
      setLocating(false);
    }
  };

  const ensureUserLocation = async () => {
    if (userLocation) return;
    try {
      setUserLocation(await getCurrentCoordinates());
    } catch (error) {
      Alert.alert('Localização', error.message);
    }
  };

  const markers = useMemo(
    () =>
      reports.map((item) => ({
        id: item.id,
        latitude: Number(item.latitude),
        longitude: Number(item.longitude),
        title: item.title,
        urgency: item.urgency,
        status: item.status,
        color: getMarkerColor(item),
        isSelected: item.id === selectedReportId,
      })),
    [reports, selectedReportId]
  );

  const selectedReport = useMemo(
    () => reports.find((item) => item.id === selectedReportId) || null,
    [reports, selectedReportId]
  );

  const handleMarkerPress = (markerId) => {
    setSelectedReportId(markerId);
    const target = reports.find((r) => r.id === markerId);
    if (target) {
      setFocusLocation({
        latitude: Number(target.latitude),
        longitude: Number(target.longitude),
        ts: Date.now(),
      });
    }
  };

  const selectedDistance = useMemo(() => {
    if (!selectedReport || !userLocation) return null;
    return formatDistance(
      calculateDistanceKm(
        userLocation.latitude,
        userLocation.longitude,
        Number(selectedReport.latitude),
        Number(selectedReport.longitude)
      )
    );
  }, [selectedReport, userLocation]);

  const focusNearestReport = useCallback(() => {
    if (!userLocation || hasValidCoordinates(focusReport) || reports.length === 0) return;

    const nearest = reports.reduce((closest, report) => {
      if (!hasValidCoordinates(report)) return closest;
      const distance = calculateDistanceKm(
        userLocation.latitude,
        userLocation.longitude,
        Number(report.latitude),
        Number(report.longitude)
      );
      return !closest || distance < closest.distance
        ? { report, distance }
        : closest;
    }, null);

    if (!nearest) return;
    setSelectedReportId(nearest.report.id);
    setFocusLocation({
      latitude: Number(nearest.report.latitude),
      longitude: Number(nearest.report.longitude),
      zoom: 15,
      ts: Date.now(),
    });
  }, [focusReport, reports, userLocation]);

  useEffect(() => {
    focusNearestReport();
  }, [focusNearestReport]);

  const activeModalCount = (selectedCategory ? 1 : 0) + (selectedUrgency ? 1 : 0);

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerLeft}>
          {isStackScreen && (
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <MaterialIcons name="arrow-back" size={22} color={COLORS.text} />
            </TouchableOpacity>
          )}
          <View>
            <Text style={styles.headerTitle}>Mapa de Ocorrências</Text>
            <Text style={styles.headerSubtitle}>
              {reports.length}{' '}
              {reports.length === 1 ? 'caso geolocalizado' : 'casos geolocalizados'}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => setFilterModalVisible(true)}
            activeOpacity={0.8}
          >
            <MaterialIcons name="tune" size={22} color={COLORS.text} />
            {activeModalCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeModalCount}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.iconButton}
            onPress={loadMapReports}
            activeOpacity={0.8}
          >
            <MaterialIcons name="refresh" size={22} color={COLORS.text} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.filterBarWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterBar}
        >
          {QUICK_FILTERS.map((filter) => {
            const active = quickFilter === filter.key;
            return (
              <TouchableOpacity
                key={filter.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => {
                  setQuickFilter(filter.key);
                  setSelectedReportId(null);
                  if (!userLocation) ensureUserLocation();
                }}
                activeOpacity={0.8}
              >
                <MaterialIcons
                  name={filter.icon}
                  size={15}
                  color={active ? '#fff' : COLORS.text}
                />
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {filter.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.mapWrapper}>
        <LeafletMap
          mode="explore"
          initialCenter={userLocation || DEFAULT_MAP_CENTER}
          initialZoom={13}
          markers={markers}
          userLocation={userLocation}
          focusLocation={focusLocation}
          fitToMarkers
          onMarkerPress={handleMarkerPress}
          style={styles.map}
        />

        <View style={styles.legendBar}>
          {LEGEND_ITEMS.map((item) => (
            <View key={item.label} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: item.color }]} />
              <Text style={styles.legendText}>{item.label}</Text>
            </View>
          ))}
        </View>

        <TouchableOpacity
          style={[styles.gpsFab, selectedReport && { bottom: 200 }]}
          onPress={handleCenterOnUser}
          disabled={locating}
          activeOpacity={0.85}
        >
          {locating ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <MaterialIcons name="my-location" size={22} color={COLORS.primary} />
          )}
        </TouchableOpacity>

        {!loading && reports.length === 0 && (
          <View style={styles.emptyBanner}>
            <MaterialIcons name="location-off" size={18} color={COLORS.textMuted} />
            <Text style={styles.emptyBannerText}>
              Nenhuma denúncia com localização no mapa para este filtro.
            </Text>
          </View>
        )}

        {selectedReport && (
          <View style={[styles.previewCard, { marginBottom: Math.max(insets.bottom, 10) }]}>
            <View style={styles.previewHeader}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.previewTitle} numberOfLines={1}>
                  {selectedReport.title}
                </Text>
                <View style={styles.previewMetaRow}>
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor:
                          REPORT_STATUS_MAP[selectedReport.status]?.color || COLORS.textMuted,
                      },
                    ]}
                  >
                    <Text style={styles.statusPillText}>
                      {REPORT_STATUS_MAP[selectedReport.status]?.text || selectedReport.status}
                    </Text>
                  </View>
                  <Text style={styles.previewAuthor} numberOfLines={1}>
                    {selectedReport.is_anonymous
                      ? selectedReport.is_owner
                        ? 'Anônimo (Você)'
                        : 'Anônimo'
                      : selectedReport.user_name || 'Usuário'}
                  </Text>
                  {selectedDistance ? (
                    <Text style={styles.distanceText}>· {selectedDistance}</Text>
                  ) : null}
                </View>
              </View>

              <TouchableOpacity
                onPress={() => setSelectedReportId(null)}
                style={styles.closePreviewBtn}
              >
                <MaterialIcons name="close" size={18} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <ReportBadges
              category={selectedReport.category}
              urgency={selectedReport.urgency}
            />

            {!!selectedReport.location && (
              <View style={styles.previewLocationRow}>
                <MaterialIcons name="location-on" size={14} color={COLORS.primary} />
                <Text style={styles.previewLocationText} numberOfLines={1}>
                  {selectedReport.location}
                </Text>
              </View>
            )}

            <View style={styles.previewActions}>
              <TouchableOpacity
                style={styles.detailsButton}
                onPress={() =>
                  navigation.navigate('ReportDetail', { report: selectedReport, user })
                }
                activeOpacity={0.85}
              >
                <MaterialIcons name="visibility" size={17} color="#fff" />
                <Text style={styles.detailsButtonText}>Ver detalhes</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.routeButton}
                onPress={() =>
                  openInExternalMaps(
                    selectedReport.latitude,
                    selectedReport.longitude,
                    selectedReport.title
                  )
                }
                activeOpacity={0.85}
              >
                <MaterialIcons name="directions" size={17} color={COLORS.primary} />
                <Text style={styles.routeButtonText}>Rota</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      <FilterModal
        visible={filterModalVisible}
        onClose={() => setFilterModalVisible(false)}
        category={selectedCategory}
        urgency={selectedUrgency}
        onApply={({ category, urgency }) => {
          setSelectedCategory(category);
          setSelectedUrgency(urgency);
          setSelectedReportId(null);
          if (!userLocation) ensureUserLocation();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.background,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  headerSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  filterBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  filterBarWrapper: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.background,
  },
  filterBar: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  filterChipTextActive: {
    color: '#fff',
  },
  mapWrapper: {
    flex: 1,
    position: 'relative',
  },
  map: {
    flex: 1,
  },
  legendBar: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.text,
  },
  gpsFab: {
    position: 'absolute',
    right: 14,
    bottom: 20,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  emptyBanner: {
    position: 'absolute',
    bottom: 22,
    left: 14,
    right: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.96)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    elevation: 3,
  },
  emptyBannerText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  previewCard: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  previewTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 4,
  },
  previewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  statusPillText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  previewAuthor: {
    fontSize: 12,
    color: COLORS.textMuted,
    flexShrink: 1,
  },
  distanceText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  closePreviewBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  previewLocationText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  previewActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  detailsButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    borderRadius: 10,
  },
  detailsButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  routeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  routeButtonText: {
    color: COLORS.primary,
    fontWeight: 'bold',
    fontSize: 14,
  },
});

export default MapScreen;
