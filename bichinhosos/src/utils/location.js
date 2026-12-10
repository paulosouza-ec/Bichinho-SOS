import { Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import { COLORS } from '../theme/colors';

export const DEFAULT_MAP_CENTER = {
  latitude: -23.55052,
  longitude: -46.633308,
};

export async function searchAddressSuggestions(query, signal) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`;
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Bichinho-SOS/1.0',
    },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Falha ao pesquisar endereços (HTTP ${response.status}).`);
  }

  const data = await response.json();
  if (!Array.isArray(data?.features)) {
    throw new Error('Resposta inválida ao pesquisar endereços.');
  }

  const seen = new Set();
  return data.features
    .map((feature) => {
      const properties = feature?.properties || {};
      const coordinates = feature?.geometry?.coordinates;
      const longitude = Number(coordinates?.[0]);
      const latitude = Number(coordinates?.[1]);
      const street = [properties.street, properties.housenumber]
        .filter(Boolean)
        .join(', ');
      const primary = [properties.name, street]
        .map((part) => (part ? String(part).trim() : ''))
        .filter(
          (part, index, parts) =>
            part &&
            parts.findIndex((value) => value.toLowerCase() === part.toLowerCase()) === index
        )
        .join(', ');
      const city =
        properties.city ||
        properties.town ||
        properties.village ||
        properties.municipality ||
        properties.county;
      const parts = [
        primary,
        properties.district || properties.suburb,
        city,
        properties.state,
        properties.country,
      ]
        .map((part) => (part ? String(part).trim() : ''))
        .filter(Boolean);
      const uniqueParts = parts.filter(
        (part, index) =>
          parts.findIndex((value) => value.toLowerCase() === part.toLowerCase()) === index
      );

      return {
        label: uniqueParts.join(', '),
        latitude,
        longitude,
      };
    })
    .filter(
      (suggestion) =>
        suggestion.label &&
        Number.isFinite(suggestion.latitude) &&
        suggestion.latitude >= -90 &&
        suggestion.latitude <= 90 &&
        Number.isFinite(suggestion.longitude) &&
        suggestion.longitude >= -180 &&
        suggestion.longitude <= 180
    )
    .filter((suggestion) => {
      const key = `${suggestion.label.toLowerCase()}-${suggestion.latitude}-${suggestion.longitude}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function hasValidCoordinates(report) {
  return (
    report &&
    report.latitude !== null &&
    report.latitude !== undefined &&
    report.longitude !== null &&
    report.longitude !== undefined &&
    Number.isFinite(Number(report.latitude)) &&
    Number.isFinite(Number(report.longitude))
  );
}

export function getMarkerColor(report) {
  if (!report) return COLORS.primary;
  if (report.status === 'resolved') return COLORS.primary;
  if (report.status === 'invalid') return COLORS.textMuted;
  switch (report.urgency) {
    case 'high':
      return COLORS.dangerAccent;
    case 'low':
      return COLORS.secondary;
    case 'medium':
    default:
      return COLORS.warningAccent;
  }
}

export async function getCurrentCoordinates() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Permissão de localização negada. Ative o acesso ao GPS nas configurações.');
  }

  try {
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  } catch (err) {
    const lastKnown = await Location.getLastKnownPositionAsync();
    if (lastKnown?.coords) {
      return {
        latitude: lastKnown.coords.latitude,
        longitude: lastKnown.coords.longitude,
      };
    }
    throw new Error('Não foi possível obter sua localização atual pelo GPS.');
  }
}

export async function reverseGeocodeAddress(latitude, longitude) {
  try {
    const results = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (!results || results.length === 0) return null;
    const place = results[0];

    const streetLine = [place.street, place.streetNumber].filter(Boolean).join(', ');
    const areaLine = [place.district || place.subregion, place.city].filter(Boolean).join(' - ');
    const formatted = [streetLine, areaLine].filter(Boolean).join(', ');
    return formatted || place.formattedAddress || null;
  } catch (_) {
    return null;
  }
}

export async function openInExternalMaps(latitude, longitude, label = 'Local da denúncia') {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  const encodedLabel = encodeURIComponent(label);
  const webFallbackUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  const nativeUrl = Platform.select({
    ios: `http://maps.apple.com/?ll=${lat},${lng}&q=${encodedLabel}`,
    android: `geo:${lat},${lng}?q=${lat},${lng}(${encodedLabel})`,
    default: webFallbackUrl,
  });

  try {
    const supported = await Linking.canOpenURL(nativeUrl);
    await Linking.openURL(supported ? nativeUrl : webFallbackUrl);
  } catch (_) {
    await Linking.openURL(webFallbackUrl);
  }
}

export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function formatDistance(km) {
  if (!Number.isFinite(km)) return '';
  if (km < 1) return `${Math.max(10, Math.round(km * 1000))} m`;
  return `${km.toFixed(1).replace('.', ',')} km`;
}
