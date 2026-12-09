import { Image, StyleSheet, View } from 'react-native';
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { colorTextoSobre, inicialesClub } from '../../domain/coordinador/club';
import type { ColoresEquipacion } from '../../models';
import { useTheme } from '../theme';

/**
 * Identidad del club dibujada con SVG (§8.2, §10): escudo a partir de los colores de la
 * equipación principal (o el logo subido) y `KitIcon` con camiseta, pantalón y medias.
 */

interface EscudoProps {
  nombre: string;
  colores: ColoresEquipacion;
  logoUrl?: string | null;
  size?: number;
  accessibilityLabel: string;
  testID?: string;
}

const SHIELD = 'M50 4 L92 18 L88 62 Q82 92 50 116 Q18 92 12 62 L8 18 Z';

export function Escudo({
  nombre,
  colores,
  logoUrl,
  size = 96,
  accessibilityLabel,
  testID,
}: EscudoProps) {
  const { palette } = useTheme();
  if (logoUrl) {
    return (
      <Image
        testID={testID}
        source={{ uri: logoUrl }}
        accessibilityLabel={accessibilityLabel}
        style={{ width: size, height: size * 1.2 }}
        resizeMode="contain"
      />
    );
  }
  const iniciales = inicialesClub(nombre);
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Svg width={size} height={size * 1.2} viewBox="0 0 100 120">
        <Path d={SHIELD} fill={colores.camiseta} stroke={palette.border} strokeWidth={3} />
        <Path d="M50 4 L50 116 Q18 92 12 62 L8 18 Z" fill={colores.pantalon} opacity={0.35} />
        <Rect x={8} y={44} width={84} height={22} fill={colores.medias} opacity={0.9} />
        <SvgText
          x={50}
          y={61}
          fontSize={iniciales.length > 2 ? 16 : 20}
          fontWeight="bold"
          fill={colorTextoSobre(colores.medias)}
          textAnchor="middle"
        >
          {iniciales}
        </SvgText>
      </Svg>
    </View>
  );
}

interface KitIconProps {
  colores: ColoresEquipacion;
  size?: number;
  accessibilityLabel: string;
  testID?: string;
}

/** Camiseta, pantalón y medias con los colores de una equipación (`KitIcon`). */
export function KitIcon({ colores, size = 72, accessibilityLabel, testID }: KitIconProps) {
  const { palette } = useTheme();
  const borde = palette.border;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Svg width={size} height={size * 1.5} viewBox="0 0 100 150">
        <G>
          <Path
            d="M30 8 L42 4 Q50 12 58 4 L70 8 L94 26 L82 42 L74 36 L74 70 L26 70 L26 36 L18 42 L6 26 Z"
            fill={colores.camiseta}
            stroke={borde}
            strokeWidth={2}
          />
          <Path
            d="M26 74 L74 74 L78 108 L54 108 L50 92 L46 108 L22 108 Z"
            fill={colores.pantalon}
            stroke={borde}
            strokeWidth={2}
          />
          <Rect
            x={28}
            y={112}
            width={16}
            height={34}
            rx={3}
            fill={colores.medias}
            stroke={borde}
            strokeWidth={2}
          />
          <Rect
            x={56}
            y={112}
            width={16}
            height={34}
            rx={3}
            fill={colores.medias}
            stroke={borde}
            strokeWidth={2}
          />
        </G>
      </Svg>
    </View>
  );
}

export const clubVisualStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
});
