import { COLORS } from '../theme/colors';
import React, { useState, useEffect } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

const UserAvatar = ({ uri, size = 42, style }) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [uri]);

  const shapeStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
  };

  if (uri && !hasError) {
    return (
      <Image
        source={{ uri }}
        onError={() => setHasError(true)}
        style={[shapeStyle, styles.baseAvatar, style]}
      />
    );
  }

  return (
    <View style={[shapeStyle, styles.baseAvatar, styles.placeholder, style]}>
      <MaterialIcons
        name="person"
        size={Math.round(size * 0.54)}
        color={COLORS.textSecondary}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  baseAvatar: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default UserAvatar;
