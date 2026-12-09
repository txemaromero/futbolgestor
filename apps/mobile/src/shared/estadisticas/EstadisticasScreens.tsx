import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type HostInstance } from 'react-native';

import type { NivelAcwr, NivelRiesgo, Semaforo } from '../../domain/stats/bienestar';
import type { EstadoAsistencia } from '../../models';
import {
  formatDate,
  formatDecimal,
  formatMonthShort,
  formatPercent,
  useI18n,
  type TranslateFn,
  type TranslationKey,
} from '../../i18n';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  FilterChips,
  GraficaBarras,
  GraficaDonut,
  GraficaLinea,
  LoadingState,
  Screen,
  SectionHeader,
  type ChipTone,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing, touchTarget } from '../../ui/tokens';
import {
  BarraCompartir,
  Dato,
  Datos,
  Etiqueta,
  NIVEL,
  RangoSelector,
  SinSalud,
  TemporadaDe,
  TemporadaSelector,
  TendenciaChip,
  styles as comunes,
} from './componentes';
import type { EstadisticasScreenProps } from './navigation';
import {
  useEstadisticasClubViewModel,
  useEstadisticasEquipoViewModel,
  useEstadisticasJugadorViewModel,
  type FilaRankingNombre,
} from './useEstadisticasViewModels';

/**
 * Estadísticas (§8.8, RF-006): jugador (`EstadisticasScreen` de la especificación), equipo y
 * club. Solo pintan: todo el cálculo está en `domain/stats` y los ViewModels.
 */

const NIVEL_SEMAFORO: Record<Semaforo, keyof typeof NIVEL> = {
  bueno: 'ok',
  moderado: 'medio',
  alto: 'mal',
};
const NIVEL_RIESGO: Record<NivelRiesgo, keyof typeof NIVEL> = {
  bajo: 'ok',
  moderado: 'medio',
  alto: 'mal',
};
const NIVEL_ACWR: Record<NivelAcwr, keyof typeof NIVEL> = {
  baja: 'medio',
  optimo: 'ok',
  precaucion: 'medio',
  alto: 'mal',
};
const TONO_ASISTENCIA: Record<EstadoAsistencia, ChipTone> = {
  presente: 'success',
  ausente: 'error',
  justificado: 'warning',
};
const ICONO_ASISTENCIA = {
  presente: 'checkmark-circle-outline',
  ausente: 'close-circle-outline',
  justificado: 'document-text-outline',
} as const;

/** Estados comunes: cargando, error con reintento y vacío. */
function Estado({
  testID,
  cargando,
  error,
  onRetry,
}: {
  testID: string;
  cargando: boolean;
  error: TranslationKey | null;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  if (cargando) return <LoadingState label={t('common.loading')} testID={`${testID}-cargando`} />;
  if (error) {
    return (
      <EmptyState
        icon="cloud-offline-outline"
        title={t('estadisticas.error')}
        body={t(error)}
        testID={`${testID}-error`}
        action={<Button label={t('common.retry')} onPress={onRetry} testID="btn-reintentar" />}
      />
    );
  }
  return null;
}

/** Sin equipo en la temporada elegida (o sin temporada). */
function sinEquipo(t: TranslateFn, temporada: string | null): string {
  return temporada
    ? t('estadisticas.sinEquipoTemporada', { temporada })
    : t('estadisticas.sinEquipo');
}

function useFormato() {
  const { language } = useI18n();
  return {
    pct: (v: number | null) => (v === null ? '—' : formatPercent(language, v)),
    dec: (v: number | null, digitos = 1) =>
      v === null ? '—' : formatDecimal(language, v, digitos),
    fecha: (d: Date) => formatDate(language, d, 'short'),
    mes: (d: Date) => formatMonthShort(language, d),
  };
}

// ---------------------------------------------------------------------------------------
// Jugador
// ---------------------------------------------------------------------------------------

export function EstadisticasJugadorScreen({
  route,
}: EstadisticasScreenProps<'EstadisticasJugador'>) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const f = useFormato();
  const { state, actions } = useEstadisticasJugadorViewModel(route.params);
  const captura = useRef<HostInstance>(null);
  const testID = 'screen-estadisticas-jugador';

  const selectores = (
    <>
      {state.tutelados.length > 0 ? (
        <FilterChips
          label={t('estadisticas.tutelado')}
          options={state.tutelados}
          selected={state.tuteladoUid}
          onSelect={actions.elegirTutelado}
          testID="chip-tutelado"
        />
      ) : null}
      <TemporadaSelector
        temporadas={state.temporadas}
        temporadaUid={state.temporadaUid}
        onTemporada={actions.elegirTemporada}
        equipos={state.equipos}
        equipoUid={state.equipoUid}
        onEquipo={actions.elegirEquipo}
      />
    </>
  );

  if (state.sinEquipo) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        {selectores}
        <EmptyState
          icon="stats-chart-outline"
          title={t('estadisticas.titulo')}
          body={sinEquipo(t, state.temporada)}
          testID="estadisticas-sin-equipo"
        />
      </Screen>
    );
  }
  const c = state.calculo;

  return (
    <Screen testID={testID} edges={['left', 'right']}>
      {selectores}
      <RangoSelector
        rango={state.rango}
        onChange={actions.setRango}
        finTemporada={state.finTemporada}
      />
      <Estado
        testID="estadisticas"
        cargando={state.cargando}
        error={state.error}
        onRetry={actions.reintentar}
      />
      {!state.cargando && !state.error && c?.vacio ? (
        <EmptyState
          icon="trophy-outline"
          title={t('estadisticas.vacio.titulo')}
          body={t('estadisticas.vacio.jugador')}
          testID="estadisticas-vacio"
        />
      ) : null}
      {!state.cargando && !state.error && c && !c.vacio ? (
        <>
          <BarraCompartir
            compartiendo={state.compartiendo}
            onImagen={() => void actions.compartirImagen(captura)}
            onPdf={() => void actions.compartirPdf()}
          />
          <View
            ref={captura}
            collapsable={false}
            testID="estadisticas-captura"
            style={[styles.captura, { backgroundColor: palette.background }]}
          >
            <View>
              <AppText variant="title" accessibilityRole="header" testID="estadisticas-jugador">
                {state.jugador?.nombre}
              </AppText>
              {state.equipo ? (
                <AppText tone="muted">
                  {t('estadisticas.equipoDe', { equipo: state.equipo })}
                </AppText>
              ) : null}
              <TemporadaDe temporada={state.temporada} />
            </View>

            <Card title={t('estadisticas.asistencia.titulo')} testID="seccion-asistencia">
              <Datos>
                <Dato
                  testID="dato-convocado"
                  label={t('estadisticas.asistencia.convocado')}
                  valor={String(c.asistencia.convocado)}
                />
                <Dato
                  testID="dato-presente"
                  label={t('estadisticas.asistencia.presente')}
                  valor={String(c.asistencia.presente)}
                />
                <Dato
                  testID="dato-ausente"
                  label={t('estadisticas.asistencia.ausente')}
                  valor={String(c.asistencia.ausente)}
                />
                <Dato
                  testID="dato-justificado"
                  label={t('estadisticas.asistencia.justificado')}
                  valor={String(c.asistencia.justificado)}
                />
                <Dato
                  testID="dato-tasa"
                  label={t('estadisticas.asistencia.tasa')}
                  valor={f.pct(c.asistencia.tasa)}
                />
              </Datos>
              <View style={comunes.fila}>
                <AppText testID="asistencia-media">
                  {t('estadisticas.asistencia.mediaEquipo', { valor: f.pct(c.mediaEquipo) })}
                </AppText>
                {c.comparativa ? (
                  <TendenciaChip tendencia={c.comparativa} testID="asistencia-comparativa" />
                ) : null}
              </View>
              <AppText testID="asistencia-ranking" tone={c.posicion === null ? 'muted' : 'default'}>
                {c.posicion === null
                  ? t('estadisticas.asistencia.sinRanking')
                  : t('estadisticas.asistencia.ranking', {
                      posicion: c.posicion,
                      total: c.totalRanking,
                    })}
              </AppText>
              <SectionHeader title={t('estadisticas.graficas.donut')} />
              <GraficaDonut
                testID="grafica-donut"
                centro={f.pct(c.donut.tasa)}
                segmentos={[
                  {
                    value: c.donut.asistidos,
                    color: palette.success,
                    leyenda: t('estadisticas.graficas.asistidos', { count: c.donut.asistidos }),
                  },
                  {
                    value: c.donut.faltas,
                    color: palette.error,
                    leyenda: t('estadisticas.graficas.faltas', { count: c.donut.faltas }),
                  },
                ]}
                accessibilityLabel={t('estadisticas.graficas.a11y', {
                  titulo: t('estadisticas.graficas.donut'),
                  valores: [
                    t('estadisticas.graficas.asistidos', { count: c.donut.asistidos }),
                    t('estadisticas.graficas.faltas', { count: c.donut.faltas }),
                  ].join(', '),
                })}
              />
              <SectionHeader title={t('estadisticas.graficas.asistenciaMensual')} />
              <GraficaBarras
                testID="grafica-asistencia-mensual"
                maximo={100}
                sufijo="%"
                datos={c.mensual.map((m) => ({
                  label: f.mes(m.mes),
                  value: m.tasa === null ? 0 : Math.round(m.tasa * 100),
                }))}
                accessibilityLabel={t('estadisticas.graficas.a11y', {
                  titulo: t('estadisticas.graficas.asistenciaMensual'),
                  valores: c.mensual
                    .map((m) =>
                      t('estadisticas.graficas.punto', {
                        etiqueta: f.mes(m.mes),
                        valor: f.pct(m.tasa),
                      }),
                    )
                    .join(', '),
                })}
              />
            </Card>

            <Card title={t('estadisticas.competitivas.titulo')} testID="seccion-competitivas">
              <Datos>
                {(['convocado', 'titular', 'minutos', 'goles', 'amarillas', 'rojas'] as const).map(
                  (k) => (
                    <Dato
                      key={k}
                      testID={`dato-${k === 'convocado' ? 'partidos-convocado' : k}`}
                      label={t(`estadisticas.competitivas.${k}`)}
                      valor={String(c.competitivas[k])}
                    />
                  ),
                )}
              </Datos>
              <SectionHeader title={t('estadisticas.graficas.minutos')} />
              {c.minutos.length === 0 ? (
                <AppText tone="muted" testID="grafica-minutos-vacia">
                  {t('estadisticas.competitivas.sinPartidos')}
                </AppText>
              ) : (
                <GraficaLinea
                  testID="grafica-minutos"
                  datos={c.minutos.map((p) => ({ label: f.fecha(p.fecha), value: p.minutos }))}
                  accessibilityLabel={t('estadisticas.graficas.a11y', {
                    titulo: t('estadisticas.graficas.minutos'),
                    valores: c.minutos
                      .map((p) =>
                        t('estadisticas.graficas.punto', { etiqueta: p.rival, valor: p.minutos }),
                      )
                      .join(', '),
                  })}
                />
              )}
            </Card>

            {state.sinSalud ? (
              <SinSalud />
            ) : (
              <>
                <Card title={t('estadisticas.analisis.titulo')} testID="seccion-analisis">
                  <FilaAnalisis
                    label={t('estadisticas.analisis.hooper')}
                    valor={
                      c.analisis.hooper === null
                        ? t('estadisticas.analisis.sinDatos')
                        : t('estadisticas.analisis.sobre40', { valor: c.analisis.hooper })
                    }
                    nivel={
                      c.analisis.semaforo
                        ? {
                            ...NIVEL[NIVEL_SEMAFORO[c.analisis.semaforo]],
                            label: t(`bienestar.resumen.semaforo.${c.analisis.semaforo}`),
                          }
                        : null
                    }
                    testID="analisis-hooper"
                  />
                  <FilaAnalisis
                    label={t('estadisticas.analisis.acwr')}
                    valor={
                      c.analisis.acwr.ratio === null
                        ? t('estadisticas.analisis.sinDatos')
                        : f.dec(c.analisis.acwr.ratio, 2)
                    }
                    nivel={
                      c.analisis.nivelAcwr
                        ? {
                            ...NIVEL[NIVEL_ACWR[c.analisis.nivelAcwr]],
                            label: c.analisis.fueraDeRango
                              ? `${t(`estadisticas.analisis.nivelAcwr.${c.analisis.nivelAcwr}`)} · ${t('estadisticas.analisis.fueraRango')}`
                              : t(`estadisticas.analisis.nivelAcwr.${c.analisis.nivelAcwr}`),
                          }
                        : null
                    }
                    testID="analisis-acwr"
                  />
                  <FilaAnalisis
                    label={t('estadisticas.analisis.cargaMuscular')}
                    valor={
                      c.analisis.cargaMuscular === null
                        ? t('estadisticas.analisis.sinDatos')
                        : t('estadisticas.analisis.sobre10', {
                            valor: f.dec(c.analisis.cargaMuscular),
                          })
                    }
                    nivel={null}
                    testID="analisis-carga"
                  />
                  <FilaAnalisis
                    label={t('estadisticas.analisis.riesgo')}
                    valor=""
                    nivel={{
                      ...NIVEL[NIVEL_RIESGO[c.analisis.riesgo]],
                      label: t(`bienestar.resumen.riesgo.${c.analisis.riesgo}`),
                    }}
                    testID="analisis-riesgo"
                  />
                </Card>

                <Card title={t('estadisticas.alertas.titulo')} testID="seccion-alertas">
                  {c.analisis.alertas.length === 0 ? (
                    <Etiqueta
                      label={t('estadisticas.alertas.ninguna')}
                      tone="success"
                      icon="checkmark-circle-outline"
                      testID="alertas-ninguna"
                    />
                  ) : (
                    c.analisis.alertas.map((a) => (
                      <Etiqueta
                        key={a}
                        label={t(`bienestar.resumen.alertas.${a}`)}
                        tone="warning"
                        icon="warning-outline"
                        testID={`alerta-${a}`}
                      />
                    ))
                  )}
                </Card>

                <Card title={t('estadisticas.forma.titulo')} testID="seccion-forma">
                  {c.forma.registros === 0 ? (
                    <AppText tone="muted">{t('estadisticas.forma.sinDatos')}</AppText>
                  ) : (
                    <>
                      <AppText variant="caption" tone="muted">
                        {t('estadisticas.forma.subtitulo')}
                      </AppText>
                      <Datos>
                        <Dato
                          testID="forma-sueno"
                          label={t('estadisticas.forma.sueno')}
                          valor={f.dec(c.forma.calidad_sueno)}
                        />
                        <Dato
                          testID="forma-fatiga"
                          label={t('estadisticas.forma.fatiga')}
                          valor={f.dec(c.forma.fatiga)}
                        />
                        <Dato
                          testID="forma-rpe"
                          label={t('estadisticas.forma.rpe')}
                          valor={f.dec(c.forma.rpe)}
                        />
                      </Datos>
                    </>
                  )}
                  <SectionHeader title={t('estadisticas.graficas.rpe')} />
                  {c.rpe.length === 0 ? (
                    <AppText tone="muted">{t('estadisticas.graficas.sinDatos')}</AppText>
                  ) : (
                    <GraficaLinea
                      testID="grafica-rpe"
                      maximo={10}
                      datos={c.rpe.map((p) => ({ label: f.fecha(p.fecha), value: p.rpe }))}
                      accessibilityLabel={t('estadisticas.graficas.a11y', {
                        titulo: t('estadisticas.graficas.rpe'),
                        valores: c.rpe
                          .map((p) =>
                            t('estadisticas.graficas.punto', {
                              etiqueta: f.fecha(p.fecha),
                              valor: p.rpe,
                            }),
                          )
                          .join(', '),
                      })}
                    />
                  )}
                </Card>
              </>
            )}

            <Card title={t('estadisticas.ultimosEventos.titulo')} testID="seccion-ultimos-eventos">
              {c.ultimos.length === 0 ? (
                <AppText tone="muted">{t('estadisticas.ultimosEventos.vacio')}</AppText>
              ) : (
                c.ultimos.map((e) => (
                  <View key={e.uid} style={styles.evento} testID={`ultimo-evento-${e.uid}`}>
                    <View style={comunes.flex}>
                      <AppText variant="label">{e.titulo || t(`eventos.tipos.${e.tipo}`)}</AppText>
                      <AppText variant="caption" tone="muted">
                        {`${f.fecha(e.inicio)} · ${t(`eventos.tipos.${e.tipo}`)}`}
                      </AppText>
                    </View>
                    <Etiqueta
                      label={t(`estadisticas.asistencia.${e.estado}`)}
                      tone={TONO_ASISTENCIA[e.estado]}
                      icon={ICONO_ASISTENCIA[e.estado]}
                    />
                  </View>
                ))
              )}
            </Card>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function FilaAnalisis({
  label,
  valor,
  nivel,
  testID,
}: {
  label: string;
  valor: string;
  nivel: { tone: ChipTone; icon: (typeof NIVEL)['ok']['icon']; label: string } | null;
  testID: string;
}) {
  return (
    <View style={styles.analisis} testID={testID}>
      <View style={comunes.flex}>
        <AppText variant="label">{label}</AppText>
        {valor ? <AppText testID={`${testID}-valor`}>{valor}</AppText> : null}
      </View>
      {nivel ? (
        <Etiqueta
          label={nivel.label}
          tone={nivel.tone}
          icon={nivel.icon}
          testID={`${testID}-nivel`}
        />
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------------------
// Equipo
// ---------------------------------------------------------------------------------------

const VALORACION = {
  buena: NIVEL.ok,
  mejorable: NIVEL.medio,
  baja: NIVEL.mal,
} as const;

export function EstadisticasEquipoScreen({ route }: EstadisticasScreenProps<'EstadisticasEquipo'>) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const f = useFormato();
  const { state, actions } = useEstadisticasEquipoViewModel(route.params);
  const captura = useRef<HostInstance>(null);
  const testID = 'screen-estadisticas-equipo';

  const selectores = (
    <TemporadaSelector
      temporadas={state.temporadas}
      temporadaUid={state.temporadaUid}
      onTemporada={actions.elegirTemporada}
      equipos={state.equipos}
      equipoUid={state.equipoUid}
      onEquipo={actions.elegirEquipo}
    />
  );

  if (state.sinEquipo) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        {selectores}
        <EmptyState
          icon="people-outline"
          title={t('estadisticas.titulo')}
          body={sinEquipo(t, state.temporada)}
          testID="estadisticas-sin-equipo"
        />
      </Screen>
    );
  }
  const c = state.calculo;
  const fila = (r: FilaRankingNombre, prefijo: string) => (
    <Pressable
      key={`${prefijo}-${r.jugador_uid}`}
      testID={`${prefijo}-${r.jugador_uid}`}
      accessibilityRole="button"
      accessibilityLabel={t('estadisticas.equipo.verJugador', { nombre: r.nombre })}
      onPress={() => actions.abrirJugador(r.jugador_uid)}
      style={[styles.ranking, { borderBottomColor: palette.border }]}
    >
      <AppText style={comunes.flex}>
        {t('estadisticas.equipo.fila', { posicion: r.posicion, nombre: r.nombre })}
      </AppText>
      <View style={styles.derecha}>
        <AppText variant="label">{f.pct(r.tasa)}</AppText>
        <AppText variant="caption" tone="muted">
          {t('estadisticas.equipo.presencias', { presente: r.presente, convocado: r.convocado })}
        </AppText>
      </View>
    </Pressable>
  );

  return (
    <Screen testID={testID} edges={['left', 'right']}>
      {selectores}
      <RangoSelector
        rango={state.rango}
        onChange={actions.setRango}
        finTemporada={state.finTemporada}
      />
      <Estado
        testID="estadisticas"
        cargando={state.cargando}
        error={state.error}
        onRetry={actions.reintentar}
      />
      {!state.cargando && !state.error && c?.vacio ? (
        <EmptyState
          icon="trophy-outline"
          title={t('estadisticas.vacio.titulo')}
          body={t('estadisticas.vacio.equipo')}
          testID="estadisticas-vacio"
        />
      ) : null}
      {!state.cargando && !state.error && c && !c.vacio ? (
        <>
          <BarraCompartir
            compartiendo={state.compartiendo}
            onImagen={() => void actions.compartirImagen(captura)}
            onPdf={() => void actions.compartirPdf()}
          />
          <View
            ref={captura}
            collapsable={false}
            testID="estadisticas-captura"
            style={[styles.captura, { backgroundColor: palette.background }]}
          >
            <View>
              <AppText variant="title" accessibilityRole="header" testID="estadisticas-equipo">
                {state.equipo}
              </AppText>
              <TemporadaDe temporada={state.temporada} />
            </View>
            <Card title={t('estadisticas.asistencia.titulo')} testID="seccion-resumen">
              <Datos>
                <Dato
                  testID="dato-jugadores"
                  label={t('estadisticas.equipo.jugadores')}
                  valor={String(c.jugadores)}
                />
                <Dato
                  testID="dato-entrenamientos"
                  label={t('estadisticas.equipo.entrenamientos')}
                  valor={String(c.entrenamientos)}
                />
                <Dato
                  testID="dato-asistencia-media"
                  label={t('estadisticas.equipo.asistenciaMedia')}
                  valor={f.pct(c.media)}
                />
              </Datos>
              {c.valoracion ? (
                <Etiqueta
                  label={t(`estadisticas.equipo.valoracion.${c.valoracion}`)}
                  tone={VALORACION[c.valoracion].tone}
                  icon={VALORACION[c.valoracion].icon}
                  testID="valoracion-equipo"
                />
              ) : null}
            </Card>

            <Card title={t('estadisticas.equipo.plantilla')} testID="seccion-ranking">
              {c.ranking.length === 0 ? (
                <AppText tone="muted">{t('estadisticas.asistencia.sinRanking')}</AppText>
              ) : (
                <>
                  <SectionHeader title={t('estadisticas.equipo.mejores')} />
                  {c.mejores.map((r) => fila(r, 'mejor'))}
                  {c.peores.length > 0 ? (
                    <>
                      <SectionHeader title={t('estadisticas.equipo.peores')} />
                      {c.peores.map((r) => fila(r, 'peor'))}
                    </>
                  ) : null}
                  <SectionHeader title={t('estadisticas.equipo.plantilla')} />
                  <View testID="lista-ranking">
                    {c.ranking.map((r) => fila(r, 'fila-ranking'))}
                  </View>
                </>
              )}
            </Card>

            {state.sinSalud ? (
              <SinSalud />
            ) : (
              <Card title={t('estadisticas.equipo.formaGrupo')} testID="seccion-forma-grupo">
                {c.forma.jugadores === 0 ? (
                  <AppText tone="muted">{t('estadisticas.forma.sinDatos')}</AppText>
                ) : (
                  <>
                    <AppText variant="caption" tone="muted">
                      {t('estadisticas.equipo.conDatos', { count: c.forma.jugadores })}
                    </AppText>
                    <Datos>
                      <Dato
                        testID="forma-sueno"
                        label={t('estadisticas.forma.sueno')}
                        valor={f.dec(c.forma.calidad_sueno)}
                      />
                      <Dato
                        testID="forma-fatiga"
                        label={t('estadisticas.forma.fatiga')}
                        valor={f.dec(c.forma.fatiga)}
                      />
                      <Dato
                        testID="forma-rpe"
                        label={t('estadisticas.forma.rpe')}
                        valor={f.dec(c.forma.rpe)}
                      />
                    </Datos>
                    <AppText testID="forma-riesgo">
                      {t('estadisticas.equipo.riesgoReparto', c.forma.riesgo)}
                    </AppText>
                  </>
                )}
              </Card>
            )}

            <Card title={t('estadisticas.competitivas.titulo')} testID="seccion-competitivas">
              <Datos>
                {(['pj', 'g', 'e', 'p', 'gf', 'gc', 'ta', 'tr'] as const).map((k) => (
                  <Dato
                    key={k}
                    testID={`dato-${k}`}
                    label={t(`estadisticas.competitivas.${k}`)}
                    valor={String(c.competitivas[k])}
                  />
                ))}
              </Datos>
              <AppText variant="caption" tone="muted">
                {t('estadisticas.competitivas.leyenda')}
              </AppText>
            </Card>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

// ---------------------------------------------------------------------------------------
// Club
// ---------------------------------------------------------------------------------------

const COLUMNAS = { equipo: 132, num: 52, pct: 72 } as const;

export function EstadisticasClubScreen() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const f = useFormato();
  const { state, actions } = useEstadisticasClubViewModel();
  const captura = useRef<HostInstance>(null);
  const testID = 'screen-estadisticas-club';
  const tabla = state.tabla;

  const celdas = (x: {
    asistencia: number | null;
    pj: number;
    g: number;
    e: number;
    p: number;
    lesionesActivas: number;
    bienestar: number | null;
  }) => [
    { k: 'asistencia', v: f.pct(x.asistencia), w: COLUMNAS.pct },
    { k: 'pj', v: String(x.pj), w: COLUMNAS.num },
    { k: 'g', v: String(x.g), w: COLUMNAS.num },
    { k: 'e', v: String(x.e), w: COLUMNAS.num },
    { k: 'p', v: String(x.p), w: COLUMNAS.num },
    { k: 'lesiones', v: String(x.lesionesActivas), w: COLUMNAS.pct },
    { k: 'bienestar', v: f.pct(x.bienestar), w: COLUMNAS.pct },
  ];
  const cabecera = [
    t('estadisticas.club.asistencia'),
    t('estadisticas.competitivas.pj'),
    t('estadisticas.competitivas.g'),
    t('estadisticas.competitivas.e'),
    t('estadisticas.competitivas.p'),
    t('estadisticas.club.lesiones'),
    t('estadisticas.club.bienestar'),
  ];

  return (
    <Screen testID={testID} edges={['left', 'right']}>
      <TemporadaSelector
        temporadas={state.temporadas}
        temporadaUid={state.temporadaUid}
        onTemporada={actions.elegirTemporada}
      />
      <RangoSelector
        rango={state.rango}
        onChange={actions.setRango}
        finTemporada={state.finTemporada}
      />
      <Estado
        testID="estadisticas"
        cargando={state.cargando}
        error={state.error}
        onRetry={actions.reintentar}
      />
      {!state.cargando && !state.error && state.vacio ? (
        <EmptyState
          icon="business-outline"
          title={t('estadisticas.vacio.titulo')}
          body={t('estadisticas.club.sinEquipos')}
          testID="estadisticas-vacio"
        />
      ) : null}
      {!state.cargando && !state.error && tabla && !state.vacio ? (
        <>
          <BarraCompartir
            compartiendo={state.compartiendo}
            onImagen={() => void actions.compartirImagen(captura)}
            onPdf={() => void actions.compartirPdf()}
          />
          <View
            ref={captura}
            collapsable={false}
            testID="estadisticas-captura"
            style={[styles.captura, { backgroundColor: palette.background }]}
          >
            <TemporadaDe temporada={state.temporada} />
            <ScrollView horizontal testID="tabla-club">
              <View>
                <View style={[styles.filaTabla, { borderBottomColor: palette.border }]}>
                  <AppText variant="label" style={{ width: COLUMNAS.equipo }}>
                    {t('estadisticas.club.equipo')}
                  </AppText>
                  {cabecera.map((h, i) => (
                    <AppText
                      key={h}
                      variant="label"
                      center
                      style={{ width: celdas(tabla.total)[i]?.w }}
                    >
                      {h}
                    </AppText>
                  ))}
                </View>
                {tabla.grupos.map((g) => (
                  <View key={g.categoria} testID={`grupo-${g.categoria}`}>
                    <SectionHeader title={g.categoria} />
                    {g.filas.map((x) => (
                      <Pressable
                        key={x.equipo_uid}
                        testID={`fila-club-${x.equipo_uid}`}
                        accessibilityRole="button"
                        accessibilityLabel={t('estadisticas.club.verEquipo', { equipo: x.nombre })}
                        onPress={() => actions.abrirEquipo(x.equipo_uid)}
                        style={[styles.filaTabla, { borderBottomColor: palette.border }]}
                      >
                        <AppText style={{ width: COLUMNAS.equipo }}>{x.nombre}</AppText>
                        {celdas(x).map((celda) => (
                          <AppText
                            key={celda.k}
                            center
                            style={{ width: celda.w }}
                            testID={`celda-${x.equipo_uid}-${celda.k}`}
                          >
                            {celda.v}
                          </AppText>
                        ))}
                      </Pressable>
                    ))}
                  </View>
                ))}
                <View
                  testID="fila-club-total"
                  style={[styles.filaTabla, { borderBottomColor: palette.border }]}
                >
                  <AppText variant="label" style={{ width: COLUMNAS.equipo }}>
                    {t('estadisticas.club.total')}
                  </AppText>
                  {celdas(tabla.total).map((celda) => (
                    <AppText key={celda.k} variant="label" center style={{ width: celda.w }}>
                      {celda.v}
                    </AppText>
                  ))}
                </View>
              </View>
            </ScrollView>
            <AppText variant="caption" tone="muted">
              {t('estadisticas.club.leyenda')}
            </AppText>
            <AppText variant="caption" tone="muted">
              {t('estadisticas.competitivas.leyenda')}
            </AppText>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  captura: { gap: spacing.sm, paddingBottom: spacing.sm },
  analisis: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  evento: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: 4 },
  ranking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.min,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  derecha: { alignItems: 'flex-end' },
  filaTabla: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget.min,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
