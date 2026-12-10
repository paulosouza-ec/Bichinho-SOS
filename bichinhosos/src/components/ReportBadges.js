import { COLORS } from '../theme/colors';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { getCategoryInfo, getUrgencyInfo } from '../constants/reportOptions';

const ReportBadges = ({ category, urgency, size = 'sm', style }) => {
  const categoryInfo = getCategoryInfo(category);
  const urgencyInfo = getUrgencyInfo(urgency);
  const isLarge = size === 'md';
  const isHigh = urgencyInfo.key === 'high';

  return (
    <View style={[styles.badgesRow, isLarge && styles.badgesRowLarge, style]}>
      {categoryInfo && (
        <View style={[styles.categoryBadge, isLarge && styles.badgeLarge]}>
          <MaterialIcons
            name={categoryInfo.icon}
            size={isLarge ? 13 : 12}
            color={COLORS.textSecondary}
            style={styles.badgeIcon}
          />
          <Text style={[styles.categoryText, isLarge && styles.badgeTextLarge]}>
            {categoryInfo.label}
          </Text>
        </View>
      )}

      <View
        style={[
          styles.urgencyBadge,
          isLarge && styles.badgeLarge,
          isHigh && styles.urgencyHighBadge,
        ]}
      >
        <View
          style={[
            styles.urgencyDot,
            { backgroundColor: urgencyInfo.accentColor },
          ]}
        />
        <Text
          style={[
            styles.urgencyText,
            isLarge && styles.badgeTextLarge,
            isHigh && styles.urgencyHighText,
          ]}
        >
          {urgencyInfo.badgeLabel}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginBottom: 8,
    gap: 6,
  },
  badgesRowLarge: {
    marginBottom: 12,
    gap: 8,
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeLarge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
  },
  badgeIcon: {
    marginRight: 4,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.text,
  },
  urgencyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  urgencyHighBadge: {
    backgroundColor: COLORS.dangerSoft,
  },
  urgencyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  urgencyText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  urgencyHighText: {
    color: COLORS.danger,
    fontWeight: '700',
  },
  badgeTextLarge: {
    fontSize: 12,
  },
});

export default ReportBadges;
