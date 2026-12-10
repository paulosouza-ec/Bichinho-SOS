import { COLORS } from '../theme/colors';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  Switch,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Modal,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useVideoPlayer, VideoView } from 'expo-video';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { reportService } from '../services/database';
import api from '../services/api';
import { REPORT_CATEGORIES, REPORT_URGENCIES } from '../constants/reportOptions';
import LeafletMap from '../components/LeafletMap';
import {
  DEFAULT_MAP_CENTER,
  getCurrentCoordinates,
  reverseGeocodeAddress,
  searchAddressSuggestions,
} from '../utils/location';

const VideoPreview = ({ uri }) => {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
    videoPlayer.play();
  });

  return (
    <VideoView
      player={player}
      style={styles.previewImage}
      contentFit="cover"
      nativeControls={false}
    />
  );
};

const ReportScreen = ({ navigation, route }) => {
  const { user, reportToEdit } = route.params;
  const insets = useSafeAreaInsets();
  const isEditMode = !!reportToEdit;

  useEffect(() => {
    if (!isEditMode && user?.user_type === 'agency') {
      Alert.alert('Ação não permitida', 'Agências não podem criar denúncias.');
      navigation.goBack();
    }
  }, [isEditMode, user?.user_type, navigation]);

  const [title, setTitle] = useState(reportToEdit?.title || '');
  const [description, setDescription] = useState(reportToEdit?.description || '');
  const [location, setLocation] = useState(reportToEdit?.location || '');
  const [latitude, setLatitude] = useState(
    reportToEdit?.latitude !== null && reportToEdit?.latitude !== undefined
      ? Number(reportToEdit.latitude)
      : null
  );
  const [longitude, setLongitude] = useState(
    reportToEdit?.longitude !== null && reportToEdit?.longitude !== undefined
      ? Number(reportToEdit.longitude)
      : null
  );
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [searchingLocations, setSearchingLocations] = useState(false);
  const [locationSearchError, setLocationSearchError] = useState('');
  const [locating, setLocating] = useState(false);
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [draftCoords, setDraftCoords] = useState(null);
  const [pickerFocus, setPickerFocus] = useState(null);
  const [category, setCategory] = useState(reportToEdit?.category || '');
  const [urgency, setUrgency] = useState(reportToEdit?.urgency || 'medium');
  const [isAnonymous, setIsAnonymous] = useState(reportToEdit?.is_anonymous || false);
  const [focusedField, setFocusedField] = useState(null);

  const [media, setMedia] = useState(null);
  const [mediaUrl, setMediaUrl] = useState(reportToEdit?.photo_uri || null);
  const [mediaType, setMediaType] = useState(reportToEdit?.media_type || null);

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const query = location.trim();
    if (
      isEditMode ||
      (latitude !== null && longitude !== null) ||
      query.length < 3
    ) {
      setLocationSuggestions([]);
      setSearchingLocations(false);
      setLocationSearchError('');
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setLocationSuggestions([]);
    setSearchingLocations(true);
    setLocationSearchError('');

    const timeout = setTimeout(async () => {
      try {
        const suggestions = await searchAddressSuggestions(query, controller.signal);
        if (active) setLocationSuggestions(suggestions);
      } catch (error) {
        if (active && error.name !== 'AbortError') {
          console.error('Erro ao pesquisar endereços:', error);
          setLocationSearchError(
            'Não foi possível pesquisar endereços. Verifique sua conexão e tente novamente.'
          );
        }
      } finally {
        if (active) setSearchingLocations(false);
      }
    }, 700);

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [isEditMode, latitude, location, longitude]);

  const pickMedia = async () => {
    if (isEditMode) {
      Alert.alert('Aviso', 'A edição de fotos ou vídeos não é permitida no momento.');
      return;
    }

    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão necessária', 'Acesse sua galeria para adicionar mídias.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.7,
      videoMaxDuration: 15,
    });

    if (!result.canceled) {
      setMedia(result.assets[0]);
      handleUpload(result.assets[0]);
    }
  };

  const removeMedia = () => {
    if (isEditMode || uploading) return;
    setMedia(null);
    setMediaUrl(null);
    setMediaType(null);
  };

  const handleUpload = async (mediaAsset) => {
    setUploading(true);
    const formData = new FormData();
    const uriParts = mediaAsset.uri.split('.');
    const fileType = uriParts[uriParts.length - 1];

    formData.append('media', {
      uri: mediaAsset.uri,
      name: `upload.${fileType}`,
      type: `${mediaAsset.type}/${fileType}`,
    });

    try {
      const response = await api.post('/api/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setMediaUrl(response.data.media_url);
      setMediaType(response.data.media_type);
    } catch (error) {
      console.error('Erro no upload: ', error);
      Alert.alert('Erro de Upload', 'Não foi possível enviar sua mídia.');
      setMedia(null);
    } finally {
      setUploading(false);
    }
  };

  const submitReport = async () => {
    if (!isEditMode && user?.user_type === 'agency') {
      Alert.alert('Ação não permitida', 'Agências não podem criar denúncias.');
      return;
    }
    if (!category) {
      Alert.alert('Atenção', 'Selecione o tipo da denúncia.');
      return;
    }
    if (!urgency) {
      Alert.alert('Atenção', 'Selecione o nível de urgência.');
      return;
    }
    if (!title.trim() || !description.trim()) {
      Alert.alert('Atenção', 'Título e descrição são obrigatórios.');
      return;
    }
    if (
      !isEditMode &&
      location.trim() &&
      (!Number.isFinite(latitude) || !Number.isFinite(longitude))
    ) {
      Alert.alert(
        'Confirme a localização',
        'Selecione um endereço sugerido ou marque o local no mapa/GPS antes de enviar.'
      );
      return;
    }
    if (uploading) {
      Alert.alert('Aguarde', 'Por favor, espere o upload da mídia terminar.');
      return;
    }

    setSubmitting(true);
    try {
      if (isEditMode) {
        const reportData = {
          title: title.trim(),
          description: description.trim(),
          location: location.trim() || null,
          latitude,
          longitude,
          category,
          urgency,
        };
        const updatedReport = await reportService.updateReport(reportToEdit.id, reportData, user.id);
        Alert.alert('Sucesso', 'Denúncia atualizada!', [
          { text: 'OK', onPress: () => navigation.navigate('ReportDetail', { report: updatedReport, user }) }
        ]);
      } else {
        const reportData = {
          userId: isAnonymous ? null : user.id,
          title: title.trim(),
          description: description.trim(),
          location: location.trim() || null,
          latitude,
          longitude,
          category,
          urgency,
          isAnonymous,
          media_url: mediaUrl,
          media_type: mediaType,
        };
        await reportService.createReport(reportData);
        Alert.alert('Sucesso', 'Denúncia registrada!', [
          { text: 'OK', onPress: () => navigation.goBack() }
        ]);
      }
    } catch (error) {
      console.error('Erro ao processar denúncia:', error);
      Alert.alert('Erro', error.message || 'Falha ao processar denúncia.');
    } finally {
      setSubmitting(false);
    }
  };

  const applyCoordinates = async (coords) => {
    setLatitude(coords.latitude);
    setLongitude(coords.longitude);
    if (!isEditMode) {
      const address = await reverseGeocodeAddress(coords.latitude, coords.longitude);
      setLocation(address || '');
    } else if (!location.trim()) {
      const address = await reverseGeocodeAddress(coords.latitude, coords.longitude);
      if (address) setLocation(address);
    }
  };

  const handleLocationChange = (value) => {
    setLocation(value);
    if (!isEditMode) {
      setLatitude(null);
      setLongitude(null);
    }
  };

  const handleSelectAddress = (suggestion) => {
    Keyboard.dismiss();
    setLocation(suggestion.label);
    setLatitude(suggestion.latitude);
    setLongitude(suggestion.longitude);
    setLocationSuggestions([]);
    setLocationSearchError('');
  };

  const handleUseCurrentLocation = async () => {
    try {
      setLocating(true);
      const coords = await getCurrentCoordinates();
      await applyCoordinates(coords);
    } catch (error) {
      Alert.alert('Localização', error.message);
    } finally {
      setLocating(false);
    }
  };

  const handleOpenMapPicker = async () => {
    if (latitude !== null && longitude !== null) {
      const current = { latitude, longitude };
      setDraftCoords(current);
      setPickerFocus({ ...current, zoom: 16, ts: Date.now() });
      setMapPickerVisible(true);
      return;
    }

    setDraftCoords(null);
    setMapPickerVisible(true);

    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status === 'granted') {
        const pos = await Location.getLastKnownPositionAsync();
        if (pos?.coords) {
          setPickerFocus({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            zoom: 15,
            ts: Date.now(),
          });
        }
      }
    } catch (_) {
      // mantém centro padrão se GPS não estiver disponível
    }
  };

  const handleCenterPickerOnGps = async () => {
    try {
      setLocating(true);
      const coords = await getCurrentCoordinates();
      setDraftCoords(coords);
      setPickerFocus({ ...coords, zoom: 16, ts: Date.now() });
    } catch (error) {
      Alert.alert('Localização', error.message);
    } finally {
      setLocating(false);
    }
  };

  const handleConfirmMapPicker = async () => {
    if (!draftCoords) {
      Alert.alert('Atenção', 'Toque no mapa para marcar o local da ocorrência.');
      return;
    }
    setMapPickerVisible(false);
    await applyCoordinates(draftCoords);
  };

  const clearCoordinates = () => {
    setLatitude(null);
    setLongitude(null);
  };

  const previewUri = media?.uri || mediaUrl;
  const activeMediaType = mediaType || media?.type || 'image';

  const renderMediaPlaceholder = () => (
    <View style={styles.card}>
      <Text style={styles.cardSectionTitle}>Mídia da ocorrência</Text>
      <TouchableOpacity
        style={[styles.mediaPicker, isEditMode && styles.mediaPickerDisabled]}
        onPress={pickMedia}
        disabled={isEditMode}
        activeOpacity={0.75}
      >
        <View style={[styles.mediaIconBadge, isEditMode && styles.mediaIconBadgeDisabled]}>
          <MaterialIcons
            name="add-photo-alternate"
            size={30}
            color={isEditMode ? COLORS.textMuted : COLORS.primary}
          />
        </View>
        <Text style={styles.mediaPickerText}>
          {isEditMode ? 'Mídia bloqueada na edição' : 'Adicionar foto ou vídeo'}
        </Text>
        <Text style={styles.mediaPickerSubText}>
          {isEditMode
            ? 'A alteração de mídia não está disponível.'
            : 'Opcional · Fotos ou vídeos de até 15 segundos'}
        </Text>
      </TouchableOpacity>
    </View>
  );

  const renderMediaPreview = () => (
    <View style={styles.card}>
      <View style={styles.mediaCardHeader}>
        <Text style={styles.cardSectionTitle}>Mídia da ocorrência</Text>
        {!isEditMode && !uploading && (
          <View style={styles.mediaHeaderActions}>
            <TouchableOpacity style={styles.mediaChipButton} onPress={pickMedia}>
              <MaterialIcons name="edit" size={14} color={COLORS.text} />
              <Text style={styles.mediaChipText}>Trocar</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.mediaChipButton, styles.removeChipButton]} onPress={removeMedia}>
              <MaterialIcons name="delete-outline" size={14} color={COLORS.danger} />
              <Text style={[styles.mediaChipText, { color: COLORS.danger }]}>Remover</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.mediaPreviewContainer}>
        {activeMediaType === 'video' ? (
          <VideoPreview uri={previewUri} />
        ) : (
          <Image source={{ uri: previewUri }} style={styles.previewImage} />
        )}
        {uploading && (
          <View style={styles.overlay}>
            <ActivityIndicator size="large" color="#fff" />
            <Text style={styles.overlayText}>Enviando mídia...</Text>
          </View>
        )}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Cabeçalho alinhado à HomeScreen */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerSubtitle}>
            {isEditMode ? 'Atualize os detalhes' : 'Ajude um animal em risco'}
          </Text>
          <Text style={styles.headerTitle}>
            {isEditMode ? 'Editar Denúncia' : 'Nova Denúncia'}
          </Text>
        </View>
        <View style={styles.headerRightSpacer} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexContainer}
      >
        <ScrollView
          contentContainerStyle={styles.contentContainer}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {previewUri ? renderMediaPreview() : renderMediaPlaceholder()}

          <View style={styles.card}>
            <Text style={styles.cardSectionTitle}>Classificação da ocorrência</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Tipo de ocorrência *</Text>
              <View style={styles.categoryGrid}>
                {REPORT_CATEGORIES.map((item) => {
                  const isSelected = category === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      style={[
                        styles.categoryOption,
                        isSelected && {
                          backgroundColor: item.bgColor,
                          borderColor: item.color,
                        },
                      ]}
                      onPress={() => setCategory(item.key)}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.categoryIconBadge,
                          { backgroundColor: isSelected ? item.color : COLORS.border },
                        ]}
                      >
                        <MaterialIcons
                          name={item.icon}
                          size={18}
                          color={isSelected ? '#fff' : COLORS.textSecondary}
                        />
                      </View>
                      <Text
                        style={[
                          styles.categoryOptionText,
                          isSelected && { color: item.color },
                        ]}
                        numberOfLines={2}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={[styles.fieldGroup, { marginBottom: 0 }]}>
              <Text style={styles.fieldLabel}>Nível de urgência *</Text>
              <View style={styles.urgencyList}>
                {REPORT_URGENCIES.map((item) => {
                  const isSelected = urgency === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      style={[
                        styles.urgencyOption,
                        isSelected && {
                          backgroundColor: item.bgColor,
                          borderColor: item.accentColor,
                        },
                      ]}
                      onPress={() => setUrgency(item.key)}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.urgencyIconBadge,
                          { backgroundColor: isSelected ? item.accentColor : COLORS.border },
                        ]}
                      >
                        <MaterialIcons
                          name={item.icon}
                          size={18}
                          color={isSelected ? '#fff' : COLORS.textSecondary}
                        />
                      </View>
                      <View style={styles.urgencyTextWrapper}>
                        <Text
                          style={[
                            styles.urgencyLabel,
                            isSelected && { color: item.color },
                          ]}
                        >
                          {item.label}
                        </Text>
                        <Text style={styles.urgencyDescription}>{item.description}</Text>
                      </View>
                      <MaterialIcons
                        name={isSelected ? 'radio-button-checked' : 'radio-button-unchecked'}
                        size={20}
                        color={isSelected ? item.accentColor : COLORS.border}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardSectionTitle}>Informações da ocorrência</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Título *</Text>
              <View
                style={[
                  styles.inputContainer,
                  focusedField === 'title' && styles.inputContainerFocused,
                ]}
              >
                <MaterialIcons
                  name="title"
                  size={20}
                  color={focusedField === 'title' ? COLORS.primary : COLORS.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Ex: Cachorro ferido próximo à praça"
                  placeholderTextColor={COLORS.textMuted}
                  value={title}
                  onChangeText={setTitle}
                  onFocus={() => setFocusedField('title')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Descrição *</Text>
              <View
                style={[
                  styles.inputContainer,
                  styles.textAreaContainer,
                  focusedField === 'description' && styles.inputContainerFocused,
                ]}
              >
                <MaterialIcons
                  name="description"
                  size={20}
                  color={focusedField === 'description' ? COLORS.primary : COLORS.textMuted}
                  style={[styles.inputIcon, styles.textAreaIcon]}
                />
                <TextInput
                  style={[styles.input, styles.textAreaInput]}
                  placeholder="Descreva o estado do animal e a situação..."
                  placeholderTextColor={COLORS.textMuted}
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  onFocus={() => setFocusedField('description')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
            </View>

            <View style={[styles.fieldGroup, { marginBottom: 0 }]}>
              <Text style={styles.fieldLabel}>Localização</Text>
              <View
                style={[
                  styles.inputContainer,
                  focusedField === 'location' && styles.inputContainerFocused,
                ]}
              >
                <MaterialIcons
                  name="location-on"
                  size={20}
                  color={focusedField === 'location' ? COLORS.primary : COLORS.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Rua, bairro ou ponto de referência"
                  placeholderTextColor={COLORS.textMuted}
                  value={location}
                  onChangeText={handleLocationChange}
                  onFocus={() => setFocusedField('location')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              {!isEditMode && searchingLocations && (
                <View style={styles.locationSearchStatus}>
                  <ActivityIndicator size="small" color={COLORS.primary} />
                  <Text style={styles.locationSearchStatusText}>Buscando endereços...</Text>
                </View>
              )}
              {!isEditMode && !!locationSearchError && (
                <Text style={styles.locationSearchMessage}>{locationSearchError}</Text>
              )}
              {!isEditMode && locationSuggestions.length > 0 && (
                <>
                  <View style={styles.locationSuggestions}>
                    {locationSuggestions.map((suggestion) => (
                      <TouchableOpacity
                        key={`${suggestion.latitude}-${suggestion.longitude}-${suggestion.label}`}
                        style={styles.locationSuggestion}
                        onPress={() => handleSelectAddress(suggestion)}
                        activeOpacity={0.75}
                      >
                        <MaterialIcons name="place" size={19} color={COLORS.primary} />
                        <Text style={styles.locationSuggestionText}>{suggestion.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={styles.locationAttribution}>
                    Dados de endereço © OpenStreetMap
                  </Text>
                </>
              )}
              {!isEditMode &&
                location.trim().length >= 3 &&
                !searchingLocations &&
                !locationSearchError &&
                locationSuggestions.length === 0 &&
                latitude === null &&
                longitude === null && (
                  <Text style={styles.locationSearchMessage}>
                    Nenhum endereço encontrado. Tente outro termo ou marque no mapa.
                  </Text>
                )}
              {!isEditMode && (
                <Text style={styles.locationSearchHint}>
                  Selecione um endereço, use o GPS ou marque no mapa para confirmar o ponto.
                </Text>
              )}

              <View style={styles.locationActionsRow}>
                <TouchableOpacity
                  style={styles.locationActionButton}
                  onPress={handleUseCurrentLocation}
                  disabled={locating}
                  activeOpacity={0.8}
                >
                  {locating ? (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                  ) : (
                    <MaterialIcons name="my-location" size={16} color={COLORS.primary} />
                  )}
                  <Text style={styles.locationActionText}>Usar meu GPS</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.locationActionButton}
                  onPress={handleOpenMapPicker}
                  activeOpacity={0.8}
                >
                  <MaterialIcons name="add-location-alt" size={16} color={COLORS.primary} />
                  <Text style={styles.locationActionText}>
                    {latitude !== null && longitude !== null ? 'Ajustar no mapa' : 'Marcar no mapa'}
                  </Text>
                </TouchableOpacity>
              </View>

              {latitude !== null && longitude !== null && (
                <View style={styles.miniMapBox}>
                  <LeafletMap
                    mode="view"
                    interactive={false}
                    initialCenter={{ latitude, longitude }}
                    initialZoom={16}
                    markers={[
                      {
                        id: 'picked-preview',
                        latitude,
                        longitude,
                        color: COLORS.primary,
                        isSelected: true,
                      },
                    ]}
                    focusLocation={{
                      latitude,
                      longitude,
                      zoom: 16,
                      ts: `${latitude}-${longitude}`,
                    }}
                    style={styles.miniMap}
                  />
                  <View style={styles.miniMapFooter}>
                    <Text style={styles.miniMapCoords}>
                      Pino: {latitude.toFixed(5)}, {longitude.toFixed(5)}
                    </Text>
                    <TouchableOpacity onPress={clearCoordinates}>
                      <Text style={styles.removePinText}>Remover pino</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.switchRow}>
              <View style={styles.switchInfo}>
                <View style={[styles.privacyIconBadge, isAnonymous && styles.privacyIconBadgeActive]}>
                  <MaterialIcons
                    name={isAnonymous ? 'visibility-off' : 'person'}
                    size={20}
                    color={isAnonymous ? COLORS.primary : COLORS.text}
                  />
                </View>
                <View style={styles.switchTextWrapper}>
                  <Text style={styles.switchLabel}>Denúncia anônima</Text>
                  <Text style={styles.anonymousDisclaimer}>
                    {isAnonymous
                      ? 'Sua identidade não será exibida para terceiros, mas você poderá acompanhar o caso.'
                      : 'Seu nome será exibido nesta denúncia.'}
                  </Text>
                </View>
              </View>
              <Switch
                value={isAnonymous}
                onValueChange={setIsAnonymous}
                disabled={isEditMode}
                trackColor={{ false: COLORS.border, true: COLORS.primaryBorder }}
                thumbColor={isAnonymous ? COLORS.primary : COLORS.background}
                ios_backgroundColor={COLORS.border}
              />
            </View>
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <TouchableOpacity
            style={[styles.submitButton, (submitting || uploading) && styles.disabledButton]}
            onPress={submitReport}
            disabled={submitting || uploading}
            activeOpacity={0.85}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <MaterialIcons
                  name={isEditMode ? 'check-circle' : 'send'}
                  size={20}
                  color="#fff"
                  style={styles.submitIcon}
                />
                <Text style={styles.submitButtonText}>
                  {isEditMode ? 'Salvar alterações' : 'Enviar denúncia'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={mapPickerVisible}
        animationType="slide"
        onRequestClose={() => setMapPickerVisible(false)}
      >
        <View style={styles.pickerModalContainer}>
          <View style={[styles.pickerHeader, { paddingTop: insets.top + 10 }]}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => setMapPickerVisible(false)}
            >
              <MaterialIcons name="close" size={22} color={COLORS.text} />
            </TouchableOpacity>
            <View style={styles.pickerHeaderCenter}>
              <Text style={styles.pickerTitle}>Marcar local no mapa</Text>
              <Text style={styles.pickerSubtitle}>
                Toque no mapa ou arraste o pino até o local
              </Text>
            </View>
            <TouchableOpacity
              style={styles.backButton}
              onPress={handleCenterPickerOnGps}
              disabled={locating}
            >
              {locating ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <MaterialIcons name="my-location" size={22} color={COLORS.primary} />
              )}
            </TouchableOpacity>
          </View>

          <LeafletMap
            mode="picker"
            initialCenter={draftCoords || DEFAULT_MAP_CENTER}
            initialZoom={draftCoords ? 16 : 13}
            selectedLocation={draftCoords}
            focusLocation={pickerFocus}
            onSelectLocation={setDraftCoords}
            style={{ flex: 1 }}
          />

          <View style={[styles.pickerFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <Text style={styles.pickerCoordsHint}>
              {draftCoords
                ? `Selecionado: ${draftCoords.latitude.toFixed(5)}, ${draftCoords.longitude.toFixed(5)}`
                : 'Nenhum ponto selecionado ainda'}
            </Text>
            <TouchableOpacity
              style={[styles.submitButton, !draftCoords && styles.disabledButton]}
              onPress={handleConfirmMapPicker}
              disabled={!draftCoords}
              activeOpacity={0.85}
            >
              <MaterialIcons name="check" size={20} color="#fff" style={styles.submitIcon} />
              <Text style={styles.submitButtonText}>Confirmar local</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  header: {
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
  headerTitleContainer: {
    flex: 1,
    marginLeft: 14,
  },
  headerSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  headerRightSpacer: {
    width: 40,
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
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
    color: COLORS.text,
    marginBottom: 12,
  },
  mediaPicker: {
    height: 160,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.primaryBorder,
    borderStyle: 'dashed',
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  mediaPickerDisabled: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  mediaIconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  mediaIconBadgeDisabled: {
    backgroundColor: COLORS.border,
  },
  mediaPickerText: {
    fontSize: 15,
    color: COLORS.text,
    fontWeight: '600',
  },
  mediaPickerSubText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  mediaCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  mediaHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  mediaChipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 20,
    marginLeft: 8,
  },
  removeChipButton: {
    backgroundColor: COLORS.dangerSoft,
  },
  mediaChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
    marginLeft: 4,
  },
  mediaPreviewContainer: {
    height: 200,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.border,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(44, 62, 80, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlayText: {
    color: '#fff',
    marginTop: 10,
    fontWeight: 'bold',
    fontSize: 14,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  categoryOption: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: COLORS.border,
  },
  categoryIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  categoryOptionText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  urgencyList: {
    gap: 8,
  },
  urgencyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1.5,
    borderColor: COLORS.border,
  },
  urgencyIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  urgencyTextWrapper: {
    flex: 1,
    marginRight: 8,
  },
  urgencyLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  urgencyDescription: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 1,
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
  textAreaContainer: {
    alignItems: 'flex-start',
  },
  inputIcon: {
    marginRight: 10,
  },
  textAreaIcon: {
    marginTop: 14,
  },
  input: {
    flex: 1,
    minHeight: 46,
    fontSize: 15,
    color: COLORS.text,
    paddingVertical: 10,
  },
  textAreaInput: {
    height: 110,
    textAlignVertical: 'top',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  privacyIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  privacyIconBadgeActive: {
    backgroundColor: COLORS.primarySoft,
  },
  switchTextWrapper: {
    flex: 1,
  },
  switchLabel: {
    fontSize: 15,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  anonymousDisclaimer: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
    lineHeight: 17,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  submitButton: {
    backgroundColor: COLORS.primary,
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
  submitIcon: {
    marginRight: 8,
  },
  submitButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  disabledButton: {
    backgroundColor: COLORS.primaryBorder,
  },
  locationActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  locationActionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  locationActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  locationSearchStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  locationSearchStatusText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  locationSearchMessage: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: COLORS.textMuted,
  },
  locationSearchHint: {
    marginTop: 8,
    fontSize: 12,
    color: COLORS.textMuted,
  },
  locationSuggestions: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  locationSuggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.background,
  },
  locationSuggestionText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
  },
  locationAttribution: {
    marginTop: 4,
    fontSize: 10,
    color: COLORS.textMuted,
    textAlign: 'right',
  },
  miniMapBox: {
    marginTop: 10,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  miniMap: {
    width: '100%',
    height: 130,
  },
  miniMapFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: COLORS.background,
  },
  miniMapCoords: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  removePinText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
  pickerModalContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  pickerHeaderCenter: {
    flex: 1,
    marginHorizontal: 12,
  },
  pickerTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  pickerSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  pickerFooter: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  pickerCoordsHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 10,
  },
});

export default ReportScreen;
