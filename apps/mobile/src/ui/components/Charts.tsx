import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { BarChart, LineChart, PieChart } from 'react-native-gifted-charts';

import { useTheme } from '../theme';
import { spacing } from '../tokens';
import { AppText } from './AppText';

/**
 * Gráficas de las estadísticas (§8.8) sobre `react-native-gifted-charts` (SVG, ADR-0056):
 * barras, línea y donut con los colores del tema. Cada gráfica es una imagen accesible con su
 * resumen en texto (`accessibilityLabel`) y los valores siempre llevan etiqueta: el color nunca
 * es la única información (§10).
 */

export interface PuntoGrafica {
  /** Etiqueta del eje X («Mar», «12/03»…). */
  label: string;
  value: number;
  /** Texto encima del punto o la barra («80 %»). */
  texto?: string;
}

/** Ancho útil dentro de una tarjeta de la pantalla (márgenes, padding y eje Y). */
function useAnchoGrafica(): number {
  const { width } = useWindowDimensions();
  return Math.max(200, width - spacing.md * 4 - 48);
}

const ALTO = 160;

interface GraficaProps {
  datos: readonly PuntoGrafica[];
  /** Valor máximo del eje Y (100 para porcentajes, 10 para el RPE…). */
  maximo?: number;
  sufijo?: string;
  accessibilityLabel: string;
  testID?: string;
}

export function GraficaBarras({ datos, maximo, sufijo, accessibilityLabel, testID }: GraficaProps) {
  const { palette } = useTheme();
  const ancho = useAnchoGrafica();
  const barra = Math.max(16, Math.min(48, ancho / Math.max(1, datos.length * 2)));
  const ejes = { color: palette.textMuted, fontSize: 12 };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={styles.grafica}
    >
      <BarChart
        data={datos.map((d) => ({ value: d.value, label: d.label, frontColor: palette.primary }))}
        width={ancho}
        height={ALTO}
        barWidth={barra}
        spacing={barra}
        initialSpacing={barra / 2}
        barBorderRadius={4}
        maxValue={maximo}
        noOfSections={4}
        yAxisLabelSuffix={sufijo}
        yAxisTextStyle={ejes}
        xAxisLabelTextStyle={ejes}
        showValuesAsTopLabel
        topLabelTextStyle={{ color: palette.text, fontSize: 12 }}
        rulesColor={palette.border}
        xAxisColor={palette.border}
        yAxisColor={palette.border}
        disableScroll
      />
    </View>
  );
}

export function GraficaLinea({ datos, maximo, sufijo, accessibilityLabel, testID }: GraficaProps) {
  const { palette } = useTheme();
  const ancho = useAnchoGrafica();
  const paso = datos.length > 1 ? (ancho - 24) / (datos.length - 1) : ancho / 2;
  const ejes = { color: palette.textMuted, fontSize: 12 };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={styles.grafica}
    >
      <LineChart
        data={datos.map((d) => ({
          value: d.value,
          label: d.label,
          dataPointText: d.texto ?? String(d.value),
          textColor: palette.text,
          textFontSize: 12,
          textShiftY: -8,
        }))}
        width={ancho}
        height={ALTO}
        spacing={paso}
        initialSpacing={12}
        endSpacing={12}
        maxValue={maximo}
        noOfSections={4}
        yAxisLabelSuffix={sufijo}
        yAxisTextStyle={ejes}
        xAxisLabelTextStyle={ejes}
        color={palette.primary}
        thickness={3}
        dataPointsColor={palette.primary}
        dataPointsRadius={4}
        areaChart
        startFillColor={palette.primary}
        endFillColor={palette.primary}
        startOpacity={0.25}
        endOpacity={0.02}
        rulesColor={palette.border}
        xAxisColor={palette.border}
        yAxisColor={palette.border}
        disableScroll
      />
    </View>
  );
}

export interface SegmentoDonut {
  value: number;
  color: string;
  /** Leyenda con el valor («Asistidos: 12»). */
  leyenda: string;
}

export function GraficaDonut({
  segmentos,
  centro,
  accessibilityLabel,
  testID,
}: {
  segmentos: readonly SegmentoDonut[];
  /** Texto del centro («80 %»). */
  centro: string;
  accessibilityLabel: string;
  testID?: string;
}) {
  const { palette } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[styles.grafica, styles.donut]}
    >
      <PieChart
        data={segmentos.filter((s) => s.value > 0).map((s) => ({ value: s.value, color: s.color }))}
        donut
        radius={64}
        innerRadius={44}
        innerCircleColor={palette.surface}
        centerLabelComponent={() => <AppText variant="label">{centro}</AppText>}
      />
      <View style={styles.leyenda}>
        {segmentos.map((s) => (
          <View key={s.leyenda} style={styles.leyendaFila}>
            <View style={[styles.muestra, { backgroundColor: s.color }]} />
            <AppText variant="caption">{s.leyenda}</AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grafica: { paddingVertical: spacing.xs, overflow: 'hidden' },
  donut: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  leyenda: { gap: spacing.xs },
  leyendaFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  muestra: { width: 12, height: 12, borderRadius: 6 },
});
