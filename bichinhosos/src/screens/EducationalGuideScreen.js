import { COLORS } from '../theme/colors';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  getCurrentCoordinates,
  reverseGeocodeAddress,
  searchAddressSuggestions,
} from '../utils/location';

const SITUATION_GUIDES = [
  {
    key: 'abandoned',
    icon: 'pets',
    color: COLORS.secondary,
    backgroundColor: COLORS.secondarySoft,
    title: 'Abandono',
    steps: [
      'Anote o endereço, horário e pontos de referência; registre imagens apenas se for seguro.',
      'Observe à distância. Não persiga, contenha ou transporte um animal desconhecido.',
      'Registre a ocorrência no app e procure uma ONG ou serviço de proteção animal da região.',
    ],
  },
  {
    key: 'abuse',
    icon: 'report-problem',
    color: COLORS.purple,
    backgroundColor: COLORS.purpleSoft,
    title: 'Suspeita de maus-tratos',
    steps: [
      'Priorize sua segurança: não confronte a pessoa suspeita nem entre em propriedade privada.',
      'Descreva fatos observáveis, data e local. Evite publicar nomes, rostos ou dados pessoais.',
      'Se o risco estiver acontecendo agora, procure as autoridades locais e registre a denúncia.',
    ],
  },
  {
    key: 'wildlife',
    icon: 'forest',
    color: COLORS.secondary,
    backgroundColor: COLORS.secondarySoft,
    title: 'Animal silvestre',
    steps: [
      'Mantenha distância e afaste crianças e animais domésticos.',
      'Não toque, capture, alimente ou transporte. A contenção pode ferir o animal e oferecer risco.',
      'Procure o CETAS/IBAMA ou o órgão ambiental local e siga a orientação antes de qualquer ação.',
    ],
  },
  {
    key: 'puppies',
    icon: 'favorite',
    color: COLORS.warm,
    backgroundColor: COLORS.warningSoft,
    title: 'Filhotes em risco',
    steps: [
      'Observe à distância se a mãe está por perto; evite separar a ninhada sem orientação.',
      'Mantenha pessoas e animais afastados do local, sem manipular os filhotes.',
      'Não ofereça leite, remédios nem alimentação forçada. Busque orientação veterinária ou de resgate.',
    ],
  },
  {
    key: 'accident',
    icon: 'warning',
    color: COLORS.danger,
    backgroundColor: COLORS.dangerSoft,
    title: 'Acidente ou atropelamento',
    steps: [
      'Cuide primeiro da sua segurança e não entre no fluxo de veículos.',
      'Evite mover o animal, puxar membros ou retirar objetos; faça isso apenas para afastá-lo de perigo imediato.',
      'Não dê medicamentos ou comida. Peça orientação de uma clínica ou equipe de resgate e informe o local exato.',
    ],
  },
];

const REGIONAL_CONTACTS = [
  {
    key: 'veterinary',
    icon: 'medical-services',
    title: 'Clínicas veterinárias e plantão 24h',
    query: 'clínica veterinária 24 horas',
  },
  {
    key: 'rescue',
    icon: 'volunteer-activism',
    title: 'ONGs e resgate animal',
    query: 'ONG resgate animal',
  },
  {
    key: 'public',
    icon: 'account-balance',
    title: 'Proteção animal municipal',
    query: 'serviço municipal de proteção animal',
  },
  {
    key: 'wildlife',
    icon: 'forest',
    title: 'Resgate de fauna / Polícia Ambiental',
    query: 'resgate fauna silvestre polícia ambiental',
  },
];

const OFFICIAL_RESOURCES = [
  {
    key: 'cetas',
    title: 'Diretório de CETAS do IBAMA',
    url: 'https://www.gov.br/ibama/pt-br/composicao/quem-e-quem/centros/cetas',
  },
  {
    key: 'ibama',
    title: 'Canais de atendimento do IBAMA',
    url: 'https://www.gov.br/ibama/pt-br/canais_atendimento/fale-conosco',
  },
];

const EducationalGuideScreen = () => {
  const [regionQuery, setRegionQuery] = useState('');
  const [locationCoordinates, setLocationCoordinates] = useState(null);
  const [locationSource, setLocationSource] = useState(null);
  const [gettingLocation, setGettingLocation] = useState(false);
  const [addressSuggestions, setAddressSuggestions] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [hasSearchedAddresses, setHasSearchedAddresses] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');

  useEffect(() => {
    const query = regionQuery.trim();
    if (locationCoordinates || query.length < 3) {
      setAddressSuggestions([]);
      setLoadingSuggestions(false);
      setHasSearchedAddresses(false);
      setSuggestionError('');
      return undefined;
    }

    const controller = new AbortController();
    setAddressSuggestions([]);
    setLoadingSuggestions(false);
    setHasSearchedAddresses(false);
    setSuggestionError('');

    const timeout = setTimeout(async () => {
      setLoadingSuggestions(true);
      try {
        const suggestions = await searchAddressSuggestions(query, controller.signal);
        setAddressSuggestions(suggestions);
        setHasSearchedAddresses(true);
      } catch (error) {
        if (!controller.signal.aborted) {
          setSuggestionError(error.message || 'Não foi possível buscar endereços.');
          setHasSearchedAddresses(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingSuggestions(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [locationCoordinates, regionQuery]);

  const handleUseCurrentLocation = async () => {
    try {
      setGettingLocation(true);
      const coordinates = await getCurrentCoordinates();
      const address = await reverseGeocodeAddress(
        coordinates.latitude,
        coordinates.longitude
      );
      setLocationCoordinates(coordinates);
      setLocationSource('current');
      setRegionQuery(
        address || `${coordinates.latitude.toFixed(5)}, ${coordinates.longitude.toFixed(5)}`
      );
    } catch (error) {
      Alert.alert('Localização', error.message || 'Não foi possível obter sua localização.');
    } finally {
      setGettingLocation(false);
    }
  };

  const handleSearchRegionalContact = async (searchTerms) => {
    const region = locationSource === 'current' && locationCoordinates
      ? `${locationCoordinates.latitude},${locationCoordinates.longitude}`
      : regionQuery.trim();
    if (!region) {
      Alert.alert('Informe uma região', 'Digite sua cidade e estado ou use sua localização atual.');
      return;
    }

    const query = encodeURIComponent(`${searchTerms} ${region}`);
    try {
      await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
    } catch (error) {
      Alert.alert('Não foi possível abrir o mapa', error.message || 'Tente novamente.');
    }
  };

  const handleOpenOfficialResource = async (url) => {
    try {
      await Linking.openURL(url);
    } catch (error) {
      Alert.alert('Não foi possível abrir o link', error.message || 'Tente novamente.');
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.heroCard}>
        <View style={styles.heroIconCircle}>
          <MaterialIcons name="menu-book" size={27} color={COLORS.primary} />
        </View>
        <View style={styles.heroTextBox}>
          <Text style={styles.heroTitle}>Base Educacional</Text>
          <Text style={styles.heroSubtitle}>
            Orientações gerais para ajudar animais com segurança.
          </Text>
        </View>
      </View>

      <View style={styles.disclaimerCard}>
        <MaterialIcons name="info-outline" size={23} color={COLORS.warning} />
        <View style={styles.disclaimerContent}>
          <Text style={styles.disclaimerTitle}>Informação educativa</Text>
          <Text style={styles.disclaimerText}>
            Este guia não substitui avaliação veterinária nem orientação das autoridades. Não
            tente capturar ou medicar um animal desconhecido.
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Guias por situação</Text>
      {SITUATION_GUIDES.map((guide) => (
        <View key={guide.key} style={styles.guideCard}>
          <View style={styles.guideHeader}>
            <View
              style={[
                styles.guideIconBox,
                { backgroundColor: guide.backgroundColor },
              ]}
            >
              <MaterialIcons name={guide.icon} size={22} color={guide.color} />
            </View>
            <Text style={styles.guideTitle}>{guide.title}</Text>
          </View>
          {guide.steps.map((step, index) => (
            <View key={`${guide.key}-${index}`} style={styles.guideStep}>
              <View style={styles.guideStepNumber}>
                <Text style={styles.guideStepNumberText}>{index + 1}</Text>
              </View>
              <Text style={styles.guideStepText}>{step}</Text>
            </View>
          ))}
        </View>
      ))}

      <Text style={styles.sectionTitle}>Primeiros cuidados gerais</Text>
      <View style={styles.card}>
        <View style={[styles.tipRow, styles.tipSpacing]}>
          <MaterialIcons name="health-and-safety" size={19} color={COLORS.primary} style={styles.tipIcon} />
          <Text style={styles.tipText}>
            Proteja primeiro as pessoas. Se for seguro, reduza o movimento ao redor e mantenha
            crianças e outros animais afastados.
          </Text>
        </View>
        <View style={[styles.tipRow, styles.tipSpacing]}>
          <MaterialIcons name="do-not-disturb-alt" size={19} color={COLORS.danger} style={styles.tipIcon} />
          <Text style={styles.tipText}>
            Não dê medicamentos, não force comida ou água e não tente imobilizar ou transportar
            um animal ferido sem orientação profissional.
          </Text>
        </View>
        <View style={styles.tipRow}>
          <MaterialIcons name="local-hospital" size={19} color={COLORS.secondary} style={styles.tipIcon} />
          <Text style={styles.tipText}>
            Em atropelamento, dificuldade para respirar, sangramento intenso ou convulsão,
            procure atendimento veterinário urgente.
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Encontre ajuda na sua região</Text>
      <View style={styles.contactCard}>
        <Text style={styles.contactDescription}>
          Informe cidade e estado ou use sua localização para buscar serviços próximos.
        </Text>
        <TextInput
          style={styles.regionInput}
          value={regionQuery}
          onChangeText={(value) => {
            setRegionQuery(value);
            setLocationCoordinates(null);
            setLocationSource(null);
          }}
          placeholder="Digite endereço, bairro ou cidade"
          placeholderTextColor={COLORS.textMuted}
          accessibilityLabel="Cidade e estado para buscar contatos"
        />
        {!locationCoordinates &&
          regionQuery.trim().length >= 3 &&
          (loadingSuggestions ||
            addressSuggestions.length > 0 ||
            hasSearchedAddresses) && (
            <View style={styles.suggestionsContainer}>
              {loadingSuggestions && (
                <View style={styles.suggestionStatus}>
                  <ActivityIndicator size="small" color={COLORS.primary} />
                  <Text style={styles.suggestionStatusText}>Buscando endereços...</Text>
                </View>
              )}
              {!!suggestionError && (
                <Text style={styles.suggestionMessage}>{suggestionError}</Text>
              )}
              {!loadingSuggestions &&
                !suggestionError &&
                addressSuggestions.length === 0 &&
                hasSearchedAddresses && (
                  <Text style={styles.suggestionMessage}>
                    Nenhum endereço encontrado. Tente informar mais detalhes.
                  </Text>
                )}
              {addressSuggestions.map((suggestion, index) => (
                <TouchableOpacity
                  key={`${suggestion.latitude}-${suggestion.longitude}-${index}`}
                  style={[
                    styles.suggestionRow,
                    index === addressSuggestions.length - 1 && styles.lastSuggestionRow,
                  ]}
                  onPress={() => {
                    setRegionQuery(suggestion.label);
                    setLocationCoordinates({
                      latitude: suggestion.latitude,
                      longitude: suggestion.longitude,
                    });
                    setLocationSource('suggestion');
                    setAddressSuggestions([]);
                    setSuggestionError('');
                    setHasSearchedAddresses(false);
                  }}
                  activeOpacity={0.75}
                >
                  <MaterialIcons name="location-on" size={18} color={COLORS.primary} />
                  <Text style={styles.suggestionText}>{suggestion.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        <TouchableOpacity
          style={styles.locationButton}
          onPress={handleUseCurrentLocation}
          disabled={gettingLocation}
          activeOpacity={0.8}
        >
          {gettingLocation ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <MaterialIcons name="my-location" size={18} color={COLORS.primary} />
          )}
          <Text style={styles.locationButtonText}>
            {gettingLocation ? 'Localizando...' : 'Usar minha localização'}
          </Text>
        </TouchableOpacity>

        <View style={styles.contactList}>
          {REGIONAL_CONTACTS.map((contact) => (
            <TouchableOpacity
              key={contact.key}
              style={styles.contactRow}
              onPress={() => handleSearchRegionalContact(contact.query)}
              activeOpacity={0.75}
            >
              <View style={styles.contactIconBox}>
                <MaterialIcons name={contact.icon} size={21} color={COLORS.primary} />
              </View>
              <Text style={styles.contactTitle}>{contact.title}</Text>
              <MaterialIcons name="open-in-new" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.officialResources}>
          {OFFICIAL_RESOURCES.map((resource) => (
            <TouchableOpacity
              key={resource.key}
              style={styles.officialResourceButton}
              onPress={() => handleOpenOfficialResource(resource.url)}
              activeOpacity={0.75}
            >
              <MaterialIcons name="open-in-new" size={16} color={COLORS.secondary} />
              <Text style={styles.officialResourceText}>{resource.title}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.contactDisclaimer}>
          Ao abrir uma busca, a cidade informada ou as coordenadas serão enviadas ao Google Maps.
          Os resultados não são verificados pelo app; confirme telefone, horário e disponibilidade
          antes de se deslocar.
        </Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 16,
    paddingBottom: 28,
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
  disclaimerCard: {
    backgroundColor: COLORS.warningSoft,
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
  },
  disclaimerContent: {
    flex: 1,
    marginLeft: 10,
  },
  disclaimerTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.warning,
    marginBottom: 3,
  },
  disclaimerText: {
    fontSize: 13,
    color: COLORS.warning,
    lineHeight: 19,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 10,
    marginTop: 4,
  },
  guideCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  guideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  guideIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  guideTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  guideStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 9,
  },
  guideStepNumber: {
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: COLORS.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 9,
    marginTop: 1,
  },
  guideStepNumberText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  guideStepText: {
    flex: 1,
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
  contactCard: {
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
  contactDescription: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
    marginBottom: 10,
  },
  regionInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 14,
    color: COLORS.text,
  },
  suggestionsContainer: {
    marginTop: 6,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  suggestionStatus: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  suggestionStatusText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  suggestionMessage: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  suggestionRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.background,
    gap: 8,
  },
  lastSuggestionRow: {
    borderBottomWidth: 0,
  },
  suggestionText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.text,
  },
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 2,
    marginBottom: 8,
  },
  locationButtonText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 7,
  },
  contactList: {
    borderTopWidth: 1,
    borderTopColor: COLORS.background,
  },
  contactRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.background,
    paddingVertical: 7,
  },
  contactIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  contactTitle: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 18,
    marginRight: 8,
  },
  officialResources: {
    paddingTop: 9,
  },
  officialResourceButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
  },
  officialResourceText: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 7,
  },
  contactDisclaimer: {
    borderTopWidth: 1,
    borderTopColor: COLORS.background,
    paddingTop: 10,
    marginTop: 4,
    color: COLORS.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
});

export default EducationalGuideScreen;
