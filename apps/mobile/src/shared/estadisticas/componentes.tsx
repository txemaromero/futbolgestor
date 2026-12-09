import { StyleSheet, View } from 'react-native';

import type { Tendencia } from '../../domain/stats/asistencia';
import { RANGOS_ESTADISTICAS, type RangoEstadisticas } from '../../domain/stats/rango';
import { formatDate, useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  FilterChips,
  Icon,
  type ChipTone,
  type IconName,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing } from '../../ui/tokens';

/**
 * Piezas comunes de las pantallas de estadísticas (§8.8): selector de periodo, botones de
 * compartir, datos compactos y etiquetas semánticas (verde mejora, rojo empeora), siempre con
 * icono y texto, nunca solo color (§10).
 */

/**
 * Selector de periodo. Si la temporada activa ya terminó, avisa de que los datos llegan hasta su
 * último día (ADR-0057).
 */
export function RangoSelector({
  rango,
  onChange,
  finTemporada,
}: {
  rango: RangoEstadisticas;
  onChange: (r: RangoEstadisticas | null) => void;
  finTemporada: Date | null;
}) {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  return (
    <View style={styles.rango}>
      <FilterChips
        label={t('estadisticas.rango.label')}
        options={RANGOS_ESTADISTICAS.map((r) => ({
          value: r,
          label: t(`estadisticas.rango.${r}`),
        }))}
        selected={rango}
        onSelect={onChange}
        testID="chip-rango"
      />
      {finTemporada ? (
        <View style={styles.aviso} testID="aviso-fin-temporada">
          <Icon name="flag-outline" size={16} color={palette.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {t('estadisticas.finTemporada', { fecha: formatDate(language, finTemporada) })}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

interface Opcion {
  value: string;
  label: string;
}

/**
 * Temporada de las estadísticas (BL-19): la activa y las 2 anteriores. En otra temporada con
 * varios equipos de la persona, también el equipo. Cada selector solo aparece si hay donde elegir.
 */
export function TemporadaSelector({
  temporadas,
  temporadaUid,
  onTemporada,
  equipos = [],
  equipoUid = null,
  onEquipo,
}: {
  temporadas: readonly Opcion[];
  temporadaUid: string | null;
  onTemporada: (uid: string | null) => void;
  equipos?: readonly Opcion[];
  equipoUid?: string | null;
  onEquipo?: (uid: string | null) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {temporadas.length > 0 ? (
        <FilterChips
          label={t('estadisticas.temporada')}
          options={temporadas}
          selected={temporadaUid}
          onSelect={onTemporada}
          testID="chip-temporada"
        />
      ) : null}
      {equipos.length > 0 && onEquipo ? (
        <FilterChips
          label={t('estadisticas.equipoSelector')}
          options={equipos}
          selected={equipoUid}
          onSelect={onEquipo}
          testID="chip-equipo"
        />
      ) : null}
    </>
  );
}

/**
 * El staff no ve el bienestar ni la salud de los equipos de otras temporadas (ADR-0078): en su
 * lugar, una nota.
 */
export function SinSalud() {
  const { t } = useI18n();
  return (
    <Card title={t('estadisticas.sinSalud.titulo')} testID="seccion-sin-salud">
      <AppText tone="muted">{t('estadisticas.sinSalud.texto')}</AppText>
    </Card>
  );
}

/** Temporada bajo el título de la vista que se comparte como imagen. */
export function TemporadaDe({ temporada }: { temporada: string | null }) {
  const { t } = useI18n();
  if (!temporada) return null;
  return (
    <AppText tone="muted" testID="estadisticas-temporada">
      {t('estadisticas.temporadaDe', { temporada })}
    </AppText>
  );
}

export function BarraCompartir({
  compartiendo,
  onImagen,
  onPdf,
}: {
  compartiendo: boolean;
  onImagen: () => void;
  onPdf: () => void;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.compartir}>
      <View style={styles.flex}>
        <Button
          label={t('estadisticas.compartir.imagen')}
          icon="image-outline"
          variant="secondary"
          loading={compartiendo}
          onPress={onImagen}
          testID="btn-compartir-imagen"
        />
      </View>
      <View style={styles.flex}>
        <Button
          label={t('estadisticas.compartir.pdf')}
          icon="document-text-outline"
          variant="secondary"
          loading={compartiendo}
          onPress={onPdf}
          testID="btn-compartir-pdf"
        />
      </View>
    </View>
  );
}

/** Dato compacto: valor grande y etiqueta («12 · Presente»). */
export function Dato({ label, valor, testID }: { label: string; valor: string; testID?: string }) {
  const { palette } = useTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${valor}`}
      style={[styles.dato, { backgroundColor: palette.surfaceMuted }]}
    >
      <AppText variant="subtitle" testID={testID ? `${testID}-valor` : undefined}>
        {valor}
      </AppText>
      <AppText variant="caption" tone="muted" center>
        {label}
      </AppText>
    </View>
  );
}

export function Datos({ children }: { children: React.ReactNode }) {
  return <View style={styles.datos}>{children}</View>;
}

/** Etiqueta con icono y texto en el color del tono. */
export function Etiqueta({
  label,
  tone,
  icon,
  testID,
}: {
  label: string;
  tone: ChipTone;
  icon: IconName;
  testID?: string;
}) {
  const { palette } = useTheme();
  const colores = {
    neutral: { bg: palette.surfaceMuted, fg: palette.text },
    info: { bg: palette.infoBg, fg: palette.text },
    success: { bg: palette.successBg, fg: palette.success },
    warning: { bg: palette.warningBg, fg: palette.warning },
    error: { bg: palette.errorBg, fg: palette.error },
  }[tone];
  return (
    <View testID={testID} style={[styles.etiqueta, { backgroundColor: colores.bg }]}>
      <Icon name={icon} size={14} color={colores.fg} />
      <AppText variant="caption" style={{ color: colores.fg }}>
        {label}
      </AppText>
    </View>
  );
}

const TENDENCIA: Record<Tendencia, { tone: ChipTone; icon: IconName }> = {
  mejora: { tone: 'success', icon: 'arrow-up' },
  empeora: { tone: 'error', icon: 'arrow-down' },
  igual: { tone: 'neutral', icon: 'remove' },
};

/** Comparativa con la media del equipo: verde mejora, rojo empeora (con flecha y texto). */
export function TendenciaChip({ tendencia, testID }: { tendencia: Tendencia; testID?: string }) {
  const { t } = useI18n();
  return (
    <Etiqueta
      label={t(`estadisticas.tendencia.${tendencia}`)}
      tone={TENDENCIA[tendencia].tone}
      icon={TENDENCIA[tendencia].icon}
      testID={testID}
    />
  );
}

/** Nivel bueno/moderado/alto (semáforo, riesgo) con su icono. */
export const NIVEL: Record<'ok' | 'medio' | 'mal', { tone: ChipTone; icon: IconName }> = {
  ok: { tone: 'success', icon: 'checkmark-circle-outline' },
  medio: { tone: 'warning', icon: 'alert-circle-outline' },
  mal: { tone: 'error', icon: 'warning-outline' },
};

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  compartir: { flexDirection: 'row', gap: spacing.xs },
  datos: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  dato: {
    flexBasis: '30%',
    flexGrow: 1,
    alignItems: 'center',
    borderRadius: radius.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: 4,
    gap: 2,
  },
  etiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  rango: { gap: spacing.xs },
  aviso: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
