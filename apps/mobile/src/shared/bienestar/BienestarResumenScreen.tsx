import { StyleSheet, View } from 'react-native';

import type { Semaforo } from '../../domain/stats/bienestar';
import { thresholds } from '../../domain/config/thresholds';
import { acwrFueraDeRango } from '../../domain/stats/bienestar';
import { useI18n } from '../../i18n';
import {
  AppText,
  Card,
  EmptyState,
  KpiCard,
  LoadingState,
  Screen,
  StatusChip,
  type ChipTone,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { useTextosEvento } from '../calendario/components';
import type { EventoScreenProps } from '../calendario/navigation';
import { useTextoZona } from '../salud/ZonaField';
import { useBienestarResumenViewModel } from './useBienestarResumenViewModel';

const TONO: Record<Semaforo, ChipTone> = { bueno: 'success', moderado: 'warning', alto: 'error' };
const TONO_RIESGO = { bajo: 'success', moderado: 'warning', alto: 'error' } as const;

const uno = (n: number | null) => (n === null ? '—' : (Math.round(n * 10) / 10).toString());

/** Resumen de bienestar de un evento para el entrenador (§8.6, §9.2). */
export function BienestarResumenScreen({ route }: EventoScreenProps<'BienestarResumen'>) {
  const { t } = useI18n();
  const textoZona = useTextoZona();
  const textos = useTextosEvento();
  const { state } = useBienestarResumenViewModel(route.params);
  const testID = 'screen-bienestar-resumen';

  if (state.cargando) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (!state.evento || state.sinPermiso || !state.resumen) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t('bienestar.resumen.sinPermiso')}
          testID="resumen-bloqueado"
        />
      </Screen>
    );
  }
  const r = state.resumen;
  const m = r.medias;

  return (
    <Screen testID={testID} edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t('bienestar.resumen.titulo')}
      </AppText>
      <AppText tone="muted">
        {[textos.titulo(state.evento), textos.cuando(state.evento)].join(' · ')}
      </AppText>
      <AppText testID="resumen-respondidos">
        {t('bienestar.resumen.respondidos', { pre: r.conPre, post: r.conPost, total: r.total })}
      </AppText>

      <Card title={t('bienestar.resumen.medias')} testID="resumen-medias">
        <View style={styles.grid}>
          <KpiCard
            testID="media-hooper"
            icon="pulse-outline"
            label={t('bienestar.resumen.hooper')}
            value={uno(m.hooper)}
          />
          <KpiCard
            testID="media-sueno"
            icon="moon-outline"
            label={t('bienestar.form.calidad_sueno')}
            value={uno(m.calidad_sueno)}
          />
          <KpiCard
            testID="media-estres"
            icon="flash-outline"
            label={t('bienestar.form.estres')}
            value={uno(m.estres)}
          />
          <KpiCard
            testID="media-fatiga"
            icon="battery-half-outline"
            label={t('bienestar.form.fatiga')}
            value={uno(m.fatiga)}
          />
          <KpiCard
            testID="media-dolor"
            icon="body-outline"
            label={t('bienestar.form.dolor_muscular')}
            value={uno(m.dolor_muscular)}
          />
          <KpiCard
            testID="media-rpe"
            icon="speedometer-outline"
            label={t('bienestar.resumen.rpe')}
            value={uno(m.rpe)}
          />
          <KpiCard
            testID="media-srpe"
            icon="barbell-outline"
            label={t('bienestar.resumen.srpe')}
            value={uno(m.srpe)}
          />
        </View>
      </Card>

      <Card title={t('bienestar.resumen.alertasTitulo')} testID="resumen-alertas">
        {r.alertas.length === 0 ? (
          <AppText tone="muted">{t('bienestar.resumen.sinAlertas')}</AppText>
        ) : (
          r.alertas.map((a) => (
            <View key={a.jugador_uid} style={styles.alerta} testID={`alerta-${a.jugador_uid}`}>
              <View style={styles.fila}>
                <AppText variant="label" style={styles.flex}>
                  {state.nombre(a.jugador_uid)}
                </AppText>
                <StatusChip
                  label={t(`bienestar.resumen.riesgo.${a.riesgo}`)}
                  tone={TONO_RIESGO[a.riesgo]}
                />
              </View>
              {a.alertas.map((tipo) => (
                <AppText key={tipo} variant="caption" testID={`alerta-${a.jugador_uid}-${tipo}`}>
                  ⚠{' '}
                  {tipo === 'molestias_repetidas'
                    ? t('bienestar.resumen.molestiasRepetidas', {
                        zonas: a.molestiasRepetidas
                          .map((m) => `${textoZona(m.zona)} (${m.veces})`)
                          .join(', '),
                        dias: thresholds.alertas.molestiasRepetidas.dias,
                      })
                    : t(`bienestar.resumen.alertas.${tipo}`)}
                </AppText>
              ))}
            </View>
          ))
        )}
      </Card>

      <Card title={t('bienestar.resumen.jugadores')} testID="resumen-jugadores">
        {r.filas.map((f) => (
          <View
            key={f.jugador_uid}
            style={styles.jugador}
            testID={`fila-bienestar-${f.jugador_uid}`}
          >
            <View style={styles.fila}>
              <AppText variant="label" style={styles.flex}>
                {state.nombre(f.jugador_uid)}
              </AppText>
              {f.semaforo ? (
                <StatusChip
                  label={`${t('bienestar.resumen.hooper')} ${f.hooper ?? '—'} · ${t(`bienestar.resumen.semaforo.${f.semaforo}`)}`}
                  tone={TONO[f.semaforo]}
                  testID={`semaforo-${f.jugador_uid}`}
                />
              ) : (
                <StatusChip label={t('bienestar.resumen.sinPre')} />
              )}
            </View>
            <AppText variant="caption" tone="muted">
              {[
                f.post
                  ? `${t('bienestar.resumen.rpe')} ${f.post.rpe} · ${t('bienestar.resumen.srpe')} ${f.srpe ?? '—'}`
                  : t('bienestar.resumen.sinPost'),
                f.acwr.ratio === null
                  ? t('bienestar.resumen.sinAcwr')
                  : `${t('bienestar.resumen.acwr', { valor: uno(f.acwr.ratio) })}${
                      acwrFueraDeRango(f.acwr.ratio)
                        ? ` · ${t('bienestar.resumen.fueraRango')}`
                        : ''
                    }`,
              ].join(' · ')}
            </AppText>
            {f.molestiasIntensas.map((mo, i) => (
              <AppText key={i} variant="caption" tone="error">
                ●{' '}
                {t('bienestar.resumen.molestia', {
                  zona: textoZona(mo.zona),
                  intensidad: mo.intensidad,
                })}
              </AppText>
            ))}
            {state.veCiclo && f.fase_menstrual ? (
              <AppText variant="caption" tone="muted" testID={`ciclo-${f.jugador_uid}`}>
                {t('bienestar.resumen.ciclo', {
                  fase: t(`bienestar.fasesMenstruales.${f.fase_menstrual}`),
                })}
              </AppText>
            ) : null}
          </View>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  alerta: { gap: 2, paddingVertical: spacing.xs },
  jugador: { gap: 2, paddingVertical: spacing.xs },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
});
