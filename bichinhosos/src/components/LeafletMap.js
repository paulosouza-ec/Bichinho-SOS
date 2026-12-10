import { COLORS } from '../theme/colors';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { MaterialIcons } from '@expo/vector-icons';
import { DEFAULT_MAP_CENTER } from '../utils/location';

// URL centralizada para facilitar troca futura do provedor de tiles
export const DEFAULT_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function buildLeafletHtml({ mode, initialCenter, initialZoom, interactive, tileUrl }) {
  const safeCenter = [
    Number.isFinite(Number(initialCenter?.latitude))
      ? Number(initialCenter.latitude)
      : DEFAULT_MAP_CENTER.latitude,
    Number.isFinite(Number(initialCenter?.longitude))
      ? Number(initialCenter.longitude)
      : DEFAULT_MAP_CENTER.longitude,
  ];
  const safeZoom = Number.isFinite(Number(initialZoom)) ? Number(initialZoom) : 14;
  const safeMode = JSON.stringify(mode);
  const safeTileUrl = JSON.stringify(tileUrl || DEFAULT_TILE_URL);
  const isInteractive = interactive !== false;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: ${COLORS.background};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .leaflet-control-attribution {
      font-size: 9px !important;
      background: rgba(255, 255, 255, 0.75) !important;
    }
    .custom-pin-wrapper {
      background: transparent;
      border: none;
    }
    .pin-container {
      position: relative;
      width: 34px;
      height: 42px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.15s ease;
    }
    .pin-container.selected {
      transform: scale(1.18);
    }
    .pin-pulse {
      position: absolute;
      bottom: 2px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      opacity: 0.35;
      animation: pulse 1.8s infinite ease-out;
    }
    @keyframes pulse {
      0% { transform: scale(0.8); opacity: 0.55; }
      100% { transform: scale(2.2); opacity: 0; }
    }
    .user-dot {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: ${COLORS.secondary};
      border: 3px solid #ffffff;
      box-shadow: 0 1px 6px rgba(0, 0, 0, 0.35);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function() {
      var mode = ${safeMode};
      var isInteractive = ${isInteractive ? 'true' : 'false'};
      var map = L.map('map', {
        center: ${JSON.stringify(safeCenter)},
        zoom: ${safeZoom},
        zoomControl: isInteractive,
        dragging: isInteractive,
        touchZoom: isInteractive,
        scrollWheelZoom: isInteractive,
        doubleClickZoom: isInteractive,
        boxZoom: isInteractive,
        keyboard: isInteractive
      });

      L.tileLayer(${safeTileUrl}, {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);

      var markersLayer = L.layerGroup().addTo(map);
      var pickerMarker = null;
      var userMarker = null;

      function postToApp(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function createPinIcon(color, isSelected, shouldPulse) {
        var pulseHtml = shouldPulse
          ? '<span class="pin-pulse" style="background:' + color + '"></span>'
          : '';
        var html =
          '<div class="pin-container' + (isSelected ? ' selected' : '') + '">' +
            pulseHtml +
            '<svg width="32" height="40" viewBox="0 0 32 40" xmlns="http://www.w3.org/2000/svg">' +
              '<path d="M16 1C8.27 1 2 7.27 2 15c0 10.5 14 24 14 24s14-13.5 14-24C30 7.27 23.73 1 16 1z" fill="' + color + '" stroke="#ffffff" stroke-width="2.5"/>' +
              '<circle cx="16" cy="15" r="5.5" fill="#ffffff"/>' +
            '</svg>' +
          '</div>';
        return L.divIcon({
          className: 'custom-pin-wrapper',
          html: html,
          iconSize: [34, 42],
          iconAnchor: [17, 40],
          popupAnchor: [0, -36]
        });
      }

      function setPickerPoint(lat, lng, notify) {
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        if (!pickerMarker) {
          pickerMarker = L.marker([lat, lng], {
            draggable: isInteractive,
            icon: createPinIcon(${JSON.stringify(COLORS.primary)}, true, false)
          }).addTo(map);
          if (isInteractive) {
            pickerMarker.on('dragend', function(ev) {
              var pos = ev.target.getLatLng();
              postToApp({ type: 'locationSelected', latitude: pos.lat, longitude: pos.lng });
            });
          }
        } else {
          pickerMarker.setLatLng([lat, lng]);
        }
        if (notify) {
          postToApp({ type: 'locationSelected', latitude: lat, longitude: lng });
        }
      }

      if (mode === 'picker' && isInteractive) {
        map.on('click', function(e) {
          setPickerPoint(e.latlng.lat, e.latlng.lng, true);
        });
      }

      window.__leafletBridge = {
        setMarkers: function(items, fitBounds) {
          markersLayer.clearLayers();
          var coords = [];
          (items || []).forEach(function(item) {
            var lat = Number(item.latitude);
            var lng = Number(item.longitude);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
            coords.push([lat, lng]);

            var color = item.color || ${JSON.stringify(COLORS.primary)};
            var shouldPulse = item.urgency === 'high' && item.status !== 'resolved' && item.status !== 'invalid';
            var marker = L.marker([lat, lng], {
              icon: createPinIcon(color, Boolean(item.isSelected), shouldPulse)
            });

            marker.on('click', function() {
              postToApp({ type: 'markerPress', markerId: item.id });
            });

            marker.addTo(markersLayer);
          });

          if (fitBounds && coords.length > 0) {
            if (coords.length === 1) {
              map.setView(coords[0], 15);
            } else {
              map.fitBounds(coords, { padding: [45, 45], maxZoom: 16 });
            }
          }
        },
        setSelectedLocation: function(loc) {
          if (!loc || !Number.isFinite(Number(loc.latitude)) || !Number.isFinite(Number(loc.longitude))) {
            if (pickerMarker) {
              map.removeLayer(pickerMarker);
              pickerMarker = null;
            }
            return;
          }
          setPickerPoint(Number(loc.latitude), Number(loc.longitude), false);
        },
        setUserLocation: function(loc) {
          if (!loc || !Number.isFinite(Number(loc.latitude)) || !Number.isFinite(Number(loc.longitude))) {
            return;
          }
          var lat = Number(loc.latitude);
          var lng = Number(loc.longitude);
          if (!userMarker) {
            userMarker = L.marker([lat, lng], {
              interactive: false,
              icon: L.divIcon({
                className: 'custom-pin-wrapper',
                html: '<div class="user-dot"></div>',
                iconSize: [16, 16],
                iconAnchor: [8, 8]
              })
            }).addTo(map);
          } else {
            userMarker.setLatLng([lat, lng]);
          }
        },
        focusLocation: function(loc) {
          if (!loc || !Number.isFinite(Number(loc.latitude)) || !Number.isFinite(Number(loc.longitude))) {
            return;
          }
          var zoom = Number.isFinite(Number(loc.zoom)) ? Number(loc.zoom) : map.getZoom();
          map.setView([Number(loc.latitude), Number(loc.longitude)], zoom, { animate: true });
        }
      };

      map.whenReady(function() {
        postToApp({ type: 'mapReady' });
      });
    })();
  </script>
</body>
</html>`;
}

const LeafletMap = ({
  mode = 'view',
  initialCenter,
  initialZoom,
  markers = [],
  selectedLocation = null,
  userLocation = null,
  focusLocation = null,
  fitToMarkers = false,
  interactive = true,
  tileUrl = DEFAULT_TILE_URL,
  onSelectLocation,
  onMarkerPress,
  style,
}) => {
  const webViewRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const hasFittedRef = useRef(false);

  const htmlContent = useMemo(
    () =>
      buildLeafletHtml({
        mode,
        initialCenter: initialCenter || selectedLocation || DEFAULT_MAP_CENTER,
        initialZoom: initialZoom ?? (mode === 'explore' ? 13 : 15),
        interactive,
        tileUrl,
      }),
    // Mantém o HTML estável após montagem para não recarregar tiles ao mover pinos
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, interactive, tileUrl]
  );

  const syncBridge = (shouldFit = false) => {
    if (!webViewRef.current || !mapReady) return;
    const script = `
      (function() {
        if (!window.__leafletBridge) return;
        window.__leafletBridge.setMarkers(${JSON.stringify(markers || [])}, ${Boolean(shouldFit)});
        ${mode === 'picker' ? `window.__leafletBridge.setSelectedLocation(${JSON.stringify(selectedLocation)});` : ''}
        window.__leafletBridge.setUserLocation(${JSON.stringify(userLocation)});
      })();
      true;
    `;
    webViewRef.current.injectJavaScript(script);
  };

  useEffect(() => {
    if (!mapReady) return;
    const shouldFit = Boolean(fitToMarkers && !hasFittedRef.current && markers.length > 0);
    if (shouldFit) {
      hasFittedRef.current = true;
    }
    syncBridge(shouldFit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, markers, selectedLocation, userLocation, fitToMarkers]);

  useEffect(() => {
    if (!mapReady || !focusLocation || !webViewRef.current) return;
    const script = `
      (function() {
        if (window.__leafletBridge) {
          window.__leafletBridge.focusLocation(${JSON.stringify(focusLocation)});
        }
      })();
      true;
    `;
    webViewRef.current.injectJavaScript(script);
  }, [mapReady, focusLocation]);

  const handleMessage = (event) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'mapReady') {
        setMapReady(true);
      } else if (data.type === 'locationSelected' && onSelectLocation) {
        onSelectLocation({
          latitude: Number(data.latitude),
          longitude: Number(data.longitude),
        });
      } else if (data.type === 'markerPress' && onMarkerPress) {
        onMarkerPress(data.markerId);
      }
    } catch (_) {
      // ignora mensagens malformadas
    }
  };

  if (loadError) {
    return (
      <View style={[styles.container, styles.fallbackBox, style]}>
        <MaterialIcons name="wifi-off" size={32} color={COLORS.textMuted} />
        <Text style={styles.fallbackText}>
          Não foi possível carregar o mapa. Verifique sua conexão.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      <WebView
        ref={webViewRef}
        source={{ html: htmlContent }}
        style={styles.webview}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="compatibility"
        nestedScrollEnabled={interactive}
        scrollEnabled={false}
        onMessage={handleMessage}
        onError={() => setLoadError(true)}
      />
      {!mapReady && (
        <View style={styles.loaderOverlay} pointerEvents="none">
          <ActivityIndicator size="small" color={COLORS.primary} />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    backgroundColor: COLORS.background,
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(240, 242, 245, 0.75)',
  },
  fallbackBox: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  fallbackText: {
    marginTop: 8,
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});

export default LeafletMap;
