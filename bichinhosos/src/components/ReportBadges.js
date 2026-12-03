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
            color="#576574"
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
    backgroundColor: '#f1f3f5',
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
    color: '#34495e',
  },
  urgencyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  urgencyHighBadge: {
    backgroundColor: '#fdecea',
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
    color: '#576574',
  },
  urgencyHighText: {
    color: '#c0392b',
    fontWeight: '700',
  },
  badgeTextLarge: {
    fontSize: 12,
  },
});

export default ReportBadges;
