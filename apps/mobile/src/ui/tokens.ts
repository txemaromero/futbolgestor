/**
 * Tokens del design system (§10). Colores de marca, paletas clara y oscura, tipografía
 * Inter (base 16, escala 12/14/16/20/24/32), espaciado en múltiplos de 8 y radios 8/12.
 * Auditoría de contraste (Fase 12, `tokens.test.ts`): texto ≥ 4.5:1 y controles ≥ 3:1 (WCAG AA)
 * en los dos temas; las áreas táctiles las audita `test/utils/accesibilidad.ts`.
 */
export const brand = {
  navy: '#0B2A4A',
  primary: '#2563EB',
  success: '#10B981',
  warning: '#F59E0B',
  error: '#DC2626',
  neutral: '#6B7280',
} as const;

export interface Palette {
  /** Cabeceras y tab bar. */
  brand: string;
  onBrand: string;
  onBrandMuted: string;
  background: string;
  surface: string;
  surfaceMuted: string;
  /** Separadores y bordes de tarjetas (decorativos). */
  border: string;
  /** Bordes de los controles (campos, chips, interruptores): contraste ≥ 3:1 con el fondo. */
  control: string;
  /** Velo detrás de los modales y hojas inferiores. */
  overlay: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  /** Enlaces y texto de acento sobre `background`/`surface` (contraste AA en ambos temas). */
  link: string;
  success: string;
  /** Texto sobre `success` sólido (botón «success»). */
  onSuccess: string;
  successBg: string;
  warning: string;
  warningBg: string;
  error: string;
  /** Texto sobre `error` sólido (botón de peligro, contador de no leídas). */
  onError: string;
  errorBg: string;
  infoBg: string;
  tabInactive: string;
}

export const lightPalette: Palette = {
  brand: brand.navy,
  onBrand: '#FFFFFF',
  onBrandMuted: '#C7D2E0',
  background: '#F5F7FA',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF2F7',
  border: '#D1D5DB',
  control: '#7D8796',
  overlay: 'rgba(0,0,0,0.5)',
  text: '#111827',
  textMuted: '#4B5563',
  primary: brand.primary,
  onPrimary: '#FFFFFF',
  link: '#1D4ED8',
  success: '#047857',
  onSuccess: '#FFFFFF',
  successBg: '#D1FAE5',
  warning: '#9A4A0C',
  warningBg: '#FEF3C7',
  error: '#B91C1C',
  onError: '#FFFFFF',
  errorBg: '#FEE2E2',
  infoBg: '#DBEAFE',
  tabInactive: '#9FB3C8',
};

export const darkPalette: Palette = {
  brand: brand.navy,
  onBrand: '#FFFFFF',
  onBrandMuted: '#C7D2E0',
  background: '#0B1220',
  surface: '#111A2E',
  surfaceMuted: '#1A2540',
  border: '#2B3A5C',
  control: '#64748B',
  overlay: 'rgba(0,0,0,0.6)',
  text: '#F9FAFB',
  textMuted: '#AEB7C6',
  primary: brand.primary,
  onPrimary: '#FFFFFF',
  link: '#93C5FD',
  success: '#34D399',
  onSuccess: '#111827',
  successBg: '#064E3B',
  warning: '#FBBF24',
  warningBg: '#78350F',
  error: '#F87171',
  onError: '#111827',
  errorBg: '#5C1616',
  infoBg: '#1E3A8A',
  tabInactive: '#94A3B8',
};

/** Colores fijos del campo de fútbol (`FootballPitch`): iguales en los dos temas. */
export const pitchColors = { cesped: '#2E7D32', lineas: '#E8F5E9' } as const;

/** Escala tipográfica: base 16 px, escala 12/14/16/20/24/32. */
export const fontSize = { xs: 12, sm: 14, md: 16, lg: 20, xl: 24, xxl: 32 } as const;

/** Familias Inter cargadas con expo-font (`@expo-google-fonts/inter`). */
export const fontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/** Espaciado en múltiplos de 8. */
export const spacing = { xs: 8, sm: 16, md: 24, lg: 32 } as const;

export const radius = { sm: 8, md: 12 } as const;

/** Áreas táctiles mínimas: 44 px en general y 60 px en acciones de campo. */
export const touchTarget = { min: 44, field: 60 } as const;

export function getPalette(scheme: 'light' | 'dark' | null | undefined): Palette {
  return scheme === 'dark' ? darkPalette : lightPalette;
}
