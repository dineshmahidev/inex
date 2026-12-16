/**
 * Central colour tokens ported from the project's design system (src/theme/colors.ts).
 * Use these instead of hardcoding hex values in screens/components.
 */
export const colors = {
  primary: '#E84AAE',
  primaryDark: '#C92F91',
  secondary: '#8B5CF6',
  accentCyan: '#27C6E8',
  accentCoral: '#FF6B5A',

  background: '#34343B',
  backgroundSecondary: '#454550',
  backgroundElevated: '#555664',

  surface: '#FFFFFF',
  surfaceSecondary: '#F4F3F7',
  surfaceMuted: '#ECEBF1',

  textPrimary: '#24232B',
  textSecondary: '#777581',
  textOnDark: '#FFFFFF',
  textMuted: '#B7B5C0',

  primarySoft: '#FCE9F4',

  success: '#22C58B',
  warning: '#F5B942',
  error: '#EF5350',
  errorSoft: 'rgba(239, 83, 80, 0.12)',
  errorBorder: 'rgba(239, 83, 80, 0.45)',
  info: '#38A9E8',

  border: '#E6E5EC',
  borderDark: '#5F6070',
  overlay: 'rgba(24, 23, 30, 0.45)',
  overlayStrong: 'rgba(20, 19, 26, 0.72)',
  scrim: 'rgba(0, 0, 0, 0.35)',
  transparent: 'transparent',
} as const;

export const gradients = {
  brand: [colors.primary, colors.secondary] as const,
  brandDeep: [colors.primaryDark, '#6D3FE0'] as const,
  sunset: [colors.accentCoral, colors.primary] as const,
  cyan: [colors.accentCyan, colors.secondary] as const,
  stage: ['#3E3E47', colors.background, '#2B2B33'] as const,
  cardOverlay: ['transparent', 'rgba(18, 17, 24, 0.15)', 'rgba(18, 17, 24, 0.92)'] as const,
  glass: ['rgba(255,255,255,0.28)', 'rgba(255,255,255,0.08)'] as const,
} as const;

export type ColorToken = keyof typeof colors;