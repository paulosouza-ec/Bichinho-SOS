import { COLORS } from '../theme/colors';
import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import moment from 'moment';
import 'moment/locale/pt-br';

moment.locale('pt-br');

/**
 * Displays the public outcome (note and/or photo) provided by an agency
 * when resolving or invalidating a report.
 */
const ResolutionCard = ({ report, compact = false, style }) => {
  if (!report) return null;

  const isResolved = report.status === 'resolved';
  const isInvalid = report.status === 'invalid';
  if (!isResolved && !isInvalid) return null;

  const note = typeof report.resolution_note === 'string' ? report.resolution_note.trim() : '';
  const photoUri = report.resolution_photo_uri || null;
  if (!note && !photoUri) return null;

  const accentColor = isResolved ? COLORS.primary : COLORS.dangerAccent;
  const bgColor = isResolved ? COLORS.primarySoft : COLORS.dangerSoft;
  const iconName = isResolved ? 'verified' : 'info-outline';
  const titleText = isResolved ? 'Parecer oficial da conclusão' : 'Motivo da invalidação';

  if (compact) {
    return (
      <View
        style={[
          styles.compactContainer,
          { backgroundColor: bgColor, borderLeftColor: accentColor },
          style,
        ]}
      >
        <View style={styles.compactHeader}>
          <MaterialIcons name={iconName} size={14} color={accentColor} />
          <Text style={[styles.compactTitle, { color: accentColor }]} numberOfLines={1}>
            {isResolved ? 'Parecer oficial' : 'Motivo'}
          </Text>
          {!!photoUri && (
            <View style={styles.compactPhotoBadge}>
              <MaterialIcons name="photo-camera" size={12} color={accentColor} />
            </View>
          )}
        </View>
        <Text style={styles.compactText} numberOfLines={2}>
          {note || 'Foto de conclusão anexada pela organização.'}
        </Text>
      </View>
    );
  }

  const resolvedAtLabel = report.resolved_at
    ? moment(report.resolved_at).format('DD/MM/YYYY [às] HH:mm')
    : null;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: bgColor, borderLeftColor: accentColor },
        style,
      ]}
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <MaterialIcons name={iconName} size={18} color={accentColor} />
          <Text style={[styles.title, { color: accentColor }]}>{titleText}</Text>
        </View>
        <View style={styles.publicBadge}>
          <Text style={styles.publicBadgeText}>Público</Text>
        </View>
      </View>

      {(report.agency_name || resolvedAtLabel) && (
        <Text style={styles.metaText}>
          {[report.agency_name, resolvedAtLabel].filter(Boolean).join(' • ')}
        </Text>
      )}

      {!!note && <Text style={styles.noteText}>{note}</Text>}

      {!!photoUri && (
        <Image
          source={{ uri: photoUri }}
          style={styles.photo}
          resizeMode="cover"
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  compactContainer: {
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 8,
  },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  compactTitle: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 5,
    flex: 1,
  },
  compactPhotoBadge: {
    marginLeft: 6,
  },
  compactText: {
    fontSize: 12,
    color: COLORS.text,
    lineHeight: 17,
  },
  container: {
    borderLeftWidth: 4,
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: 'bold',
    marginLeft: 6,
  },
  publicBadge: {
    backgroundColor: '#fff',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  publicBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  metaText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  noteText: {
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 20,
  },
  photo: {
    width: '100%',
    height: 190,
    borderRadius: 8,
    marginTop: 10,
    backgroundColor: COLORS.border,
  },
});

export default ResolutionCard;
