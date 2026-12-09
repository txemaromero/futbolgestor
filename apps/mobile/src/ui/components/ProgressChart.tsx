import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { useTheme } from '../theme';
import { fontFamily } from '../tokens';

/**
 * Gráfica de progreso 0–100 % (§8.6, recuperación de una lesión): línea con un punto por
 * seguimiento sobre una cuadrícula al 0, 50 y 100 %. Dibujada con `react-native-svg`; la
 * accesibilidad la da `accessibilityLabel` (resumen en texto del progreso).
 */
interface ProgressChartProps {
  puntos: readonly { etiqueta: string; valor: number }[];
  accessibilityLabel: string;
  height?: number;
  testID?: string;
}

const MARGEN = { izq: 32, der: 12, arriba: 12, abajo: 24 };

export function ProgressChart({
  puntos,
  accessibilityLabel,
  height = 160,
  testID,
}: ProgressChartProps) {
  const { palette } = useTheme();
  const [ancho, setAncho] = useState(300);
  const alto = height;
  const w = Math.max(1, ancho - MARGEN.izq - MARGEN.der);
  const h = alto - MARGEN.arriba - MARGEN.abajo;
  const x = (i: number) =>
    MARGEN.izq + (puntos.length <= 1 ? w / 2 : (i * w) / (puntos.length - 1));
  const y = (v: number) => MARGEN.arriba + h - (Math.max(0, Math.min(100, v)) / 100) * h;
  const d = puntos
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`)
    .join(' ');

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e: LayoutChangeEvent) => setAncho(e.nativeEvent.layout.width)}
      style={styles.caja}
    >
      <Svg width={ancho} height={alto}>
        {[0, 50, 100].map((v) => (
          <Line
            key={v}
            x1={MARGEN.izq}
            x2={MARGEN.izq + w}
            y1={y(v)}
            y2={y(v)}
            stroke={palette.border}
            strokeWidth={1}
          />
        ))}
        {[0, 50, 100].map((v) => (
          <SvgText
            key={`t${v}`}
            x={MARGEN.izq - 6}
            y={y(v) + 4}
            fontSize={11}
            fontFamily={fontFamily.regular}
            fill={palette.textMuted}
            textAnchor="end"
          >
            {`${v}`}
          </SvgText>
        ))}
        {puntos.length > 1 ? (
          <Path d={d} stroke={palette.primary} strokeWidth={3} fill="none" />
        ) : null}
        {puntos.map((p, i) => (
          <Circle
            key={`${p.etiqueta}-${i}`}
            cx={x(i)}
            cy={y(p.valor)}
            r={5}
            fill={palette.primary}
          />
        ))}
        {puntos.map((p, i) => (
          <SvgText
            key={`e${i}`}
            x={x(i)}
            y={alto - 6}
            fontSize={11}
            fontFamily={fontFamily.regular}
            fill={palette.textMuted}
            textAnchor="middle"
          >
            {p.etiqueta}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { width: '100%' },
});
