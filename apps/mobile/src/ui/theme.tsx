import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import type { Tema } from '../models';
import { getPalette, type Palette } from './tokens';

/**
 * Tema claro/oscuro (§10): la preferencia del usuario (`users.tema`) o, con «system», el
 * esquema del dispositivo.
 */
export type ColorScheme = 'light' | 'dark';

export interface Theme {
  scheme: ColorScheme;
  palette: Palette;
}

export function resolveScheme(preference: Tema, device: string | null | undefined): ColorScheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return device === 'dark' ? 'dark' : 'light';
}

/**
 * Estilo de la barra de estado: texto claro sobre la cabecera de marca (sesión abierta, bloqueo
 * e introducción) y, sin ella, el que contrasta con el fondo del tema.
 */
export function estiloBarraEstado(sobreMarca: boolean, scheme: ColorScheme): 'light' | 'dark' {
  return sobreMarca || scheme === 'dark' ? 'light' : 'dark';
}

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({
  preference = 'system',
  children,
}: {
  preference?: Tema;
  children: ReactNode;
}) {
  const device = useColorScheme();
  const scheme = resolveScheme(preference, device);
  const value = useMemo<Theme>(() => ({ scheme, palette: getPalette(scheme) }), [scheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme debe usarse dentro de <ThemeProvider>');
  return theme;
}
