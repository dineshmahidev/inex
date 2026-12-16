import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { Colors as StaticColors } from '@/constants/theme';
import { useDatabase } from '@/hooks/useDatabase';
import { radius } from '@/constants/radius';
import { spacing } from '@/constants/spacing';
import { shadows } from '@/constants/shadows';

interface GlassCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

export function GlassCard({ children, style }: GlassCardProps) {
  const { Colors } = useDatabase();
  return (
    <View style={[styles.card, { backgroundColor: Colors.card }, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: StaticColors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 0,
    ...shadows.card,
  },
});
