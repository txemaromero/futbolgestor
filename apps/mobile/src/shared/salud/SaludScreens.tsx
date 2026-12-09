import { Pressable, StyleSheet, View } from 'react-native';

import { ESTADOS_SALUD, GRAVEDADES, TIPOS_SALUD } from '../../domain/salud/salud';
import { formatDate, useI18n } from '../../i18n';
import type { Salud } from '../../models';
import {
  AppText,
  Avatar,
  Button,
  Card,
  ConfirmModal,
  DateField,
  EmptyState,
  FilterChips,
  Icon,
  InlineNotification,
  LoadingState,
  PendienteChip,
  ProgressChart,
  Screen,
  SelectField,
  StatusChip,
  TextField,
  type ChipTone,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing, touchTarget } from '../../ui/tokens';
import { useSelectTexts } from '../calendario/components';
import { useDetalleJugador } from '../convocatorias/components';
import type { SaludScreenProps } from './navigation';
import { useTextoZona, ZonaField } from './ZonaField';
import {
  useFichaEquipoViewModel,
  useMiSaludViewModel,
  useProgresoIncidencia,
  useReportarSaludViewModel,
  useSaludDetalleViewModel,
  useSaludEquipoViewModel,
  useSaludFormViewModel,
} from './useSaludViewModels';

const TONO_ESTADO: Record<Salud['estado'], ChipTone> = {
  activa: 'error',
  en_recuperacion: 'warning',
  alta: 'success',
};

function IncidenciaFila({
  salud,
  nombre,
  onPress,
  conProgreso,
}: {
  salud: Salud;
  nombre?: string;
  onPress: () => void;
  conProgreso?: boolean;
}) {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const progreso = useProgresoIncidencia(salud);
  const textoZona = useTextoZona();
  const titulo = [t(`salud.tipos.${salud.tipo}`), textoZona(salud.zona)]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      testID={`incidencia-${salud.uid}`}
      accessibilityRole="button"
      accessibilityLabel={[nombre, titulo, t(`salud.estados.${salud.estado}`)]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={[styles.fila, { borderBottomColor: palette.border }]}
    >
      <View style={styles.flex}>
        {nombre ? <AppText variant="label">{nombre}</AppText> : null}
        <AppText>{titulo}</AppText>
        <AppText variant="caption" tone="muted">
          {[formatDate(language, salud.fecha_inicio), t(`salud.gravedades.${salud.gravedad}`)].join(
            ' · ',
          )}
          {conProgreso && salud.estado !== 'alta'
            ? ` · ${t('salud.detalle.progresoValor', { valor: progreso })}`
            : ''}
        </AppText>
        <View style={styles.chips}>
          <StatusChip label={t(`salud.estados.${salud.estado}`)} tone={TONO_ESTADO[salud.estado]} />
          {!salud.revisada ? (
            <StatusChip
              label={t('salud.sinRevisar')}
              tone="warning"
              testID={`incidencia-${salud.uid}-sin-revisar`}
            />
          ) : null}
        </View>
      </View>
      <Icon name="chevron-forward" size={18} color={palette.textMuted} />
    </Pressable>
  );
}

/** Salud del equipo (staff y coordinador, §8.6). */
export function SaludEquipoScreen() {
  const { t } = useI18n();
  const { state, actions } = useSaludEquipoViewModel();
  return (
    <Screen testID="screen-salud-equipo" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t('salud.equipo.titulo')}
      </AppText>
      {state.sinRevisar > 0 ? (
        <InlineNotification
          kind="warning"
          testID="salud-sin-revisar"
          message={t('salud.equipo.pendientesRevision', { count: state.sinRevisar })}
        />
      ) : null}
      {state.puedeCrear ? (
        <Button
          testID="btn-nueva-incidencia"
          icon="add"
          label={t('salud.equipo.nueva')}
          onPress={actions.nueva}
        />
      ) : null}
      <FilterChips
        testID="filtro-estado-salud"
        label={t('salud.equipo.filtro')}
        options={[
          {
            value: 'abiertas',
            label: `${t('salud.estados.activa')} / ${t('salud.estados.en_recuperacion')}`,
          },
          ...ESTADOS_SALUD.map((e) => ({ value: e, label: t(`salud.estados.${e}`) })),
        ]}
        selected={state.filtro}
        onSelect={actions.setFiltro}
      />
      {state.equiposOpciones.length > 1 ? (
        <FilterChips
          testID="filtro-equipo-salud"
          label={t('eventos.calendario.filtroEquipo')}
          options={state.equiposOpciones}
          selected={state.equipoFiltro}
          onSelect={actions.setEquipoFiltro}
        />
      ) : null}
      {state.cargando ? (
        <LoadingState label={t('common.loading')} />
      ) : state.lista.length === 0 ? (
        <EmptyState icon="medkit-outline" title={t('salud.equipo.vacio')} testID="salud-vacio" />
      ) : (
        <Card>
          {state.lista.map((s) => (
            <IncidenciaFila
              key={s.uid}
              salud={s}
              nombre={state.nombre(s.jugador_uid)}
              onPress={() => actions.abrir(s)}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

/** Detalle de una incidencia con seguimiento y progreso (§8.6). */
export function SaludDetalleScreen({ route }: SaludScreenProps<'SaludDetalle'>) {
  const { t, language } = useI18n();
  const { state, actions } = useSaludDetalleViewModel(route.params.saludId);
  const textoZona = useTextoZona();
  const testID = 'screen-salud-detalle';
  if (state.cargando) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  const s = state.salud;
  if (!s) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t('salud.detalle.noEncontrada')}
          testID="salud-no-encontrada"
        />
      </Screen>
    );
  }
  return (
    <Screen testID={testID} edges={['left', 'right']}>
      <AppText variant="caption" tone="muted">
        {state.jugador}
      </AppText>
      <AppText variant="title" accessibilityRole="header" testID="salud-titulo">
        {[t(`salud.tipos.${s.tipo}`), textoZona(s.zona)].filter(Boolean).join(' · ')}
      </AppText>
      <View style={styles.chips}>
        <StatusChip
          label={t(`salud.estados.${s.estado}`)}
          tone={TONO_ESTADO[s.estado]}
          testID="salud-estado"
        />
        <StatusChip label={t(`salud.gravedades.${s.gravedad}`)} />
        {!s.revisada ? (
          <StatusChip
            label={t('salud.sinRevisar')}
            tone="warning"
            testID="salud-sin-revisar-chip"
          />
        ) : null}
      </View>
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="salud-error" />
      ) : null}
      <Card>
        <AppText testID="salud-desde">
          {t('salud.detalle.desde', {
            fecha: formatDate(language, s.fecha_inicio),
            dias: state.dias,
          })}
        </AppText>
        {s.fecha_alta ? (
          <AppText>
            {t('salud.detalle.altaEl', { fecha: formatDate(language, s.fecha_alta) })}
          </AppText>
        ) : s.fecha_alta_prevista ? (
          <AppText testID="salud-alta-prevista">
            {t('salud.detalle.altaPrevistaEl', {
              fecha: formatDate(language, s.fecha_alta_prevista),
            })}
          </AppText>
        ) : null}
        {s.descripcion ? <AppText>{s.descripcion}</AppText> : null}
        <AppText variant="caption" tone="muted">
          {t('salud.detalle.reportadaPor', { nombre: state.reportadaPor })}
        </AppText>
      </Card>

      {state.editable ? (
        <View style={styles.botones}>
          {!s.revisada ? (
            <Button
              testID="btn-revisar"
              icon="checkmark-done"
              label={t('salud.detalle.revisar')}
              onPress={actions.revisar}
              loading={state.submitting}
            />
          ) : null}
          <Button
            testID="btn-editar-salud"
            variant="secondary"
            icon="create-outline"
            label={t('salud.detalle.editar')}
            onPress={actions.editar}
          />
          {s.estado !== 'alta' ? (
            <Button
              testID="btn-alta"
              variant="success"
              icon="checkmark-circle-outline"
              label={t('salud.detalle.alta')}
              onPress={actions.pedirAlta}
            />
          ) : null}
        </View>
      ) : null}

      <Card title={t('salud.detalle.grafica')} testID="salud-grafica">
        <ProgressChart
          testID="grafica-progreso"
          puntos={state.serie.map((p) => ({
            etiqueta: formatDate(language, p.fecha, 'short').slice(0, 5),
            valor: p.progreso,
          }))}
          accessibilityLabel={`${t('salud.detalle.grafica')}: ${t('salud.detalle.progresoValor', { valor: state.progreso })}`}
        />
        <AppText variant="subtitle" testID="salud-progreso">
          {t('salud.detalle.progresoValor', { valor: state.progreso })}
        </AppText>
      </Card>

      <Card title={t('salud.detalle.seguimiento')} testID="salud-seguimiento">
        {state.seguimiento.length === 0 ? (
          <AppText tone="muted">{t('salud.detalle.sinSeguimiento')}</AppText>
        ) : (
          state.seguimiento.map((sg) => (
            <View key={sg.uid} style={styles.seguimiento} testID={`seguimiento-${sg.uid}`}>
              <AppText variant="label">
                {formatDate(language, sg.fecha)} ·{' '}
                {t('salud.detalle.progresoValor', { valor: sg.progreso_pct })}
              </AppText>
              <AppText>{sg.nota}</AppText>
              <AppText variant="caption" tone="muted">
                {state.nombre(sg.registrado_por)}
              </AppText>
            </View>
          ))
        )}
        {state.editable && s.estado !== 'alta' ? (
          <View style={styles.botones}>
            <TextField
              testID="input-nota-seguimiento"
              label={t('salud.detalle.nota')}
              value={state.nota}
              onChangeText={actions.setNota}
              error={state.errores.nota ? t(state.errores.nota) : undefined}
              maxLength={2000}
            />
            <TextField
              testID="input-progreso"
              label={t('salud.detalle.progreso')}
              value={state.progresoTexto}
              onChangeText={actions.setProgreso}
              keyboardType="number-pad"
              error={state.errores.progreso_pct ? t(state.errores.progreso_pct) : undefined}
              maxLength={3}
            />
            <Button
              testID="btn-guardar-seguimiento"
              icon="add"
              label={t('salud.detalle.guardarSeguimiento')}
              onPress={() => void actions.guardarSeguimiento()}
              loading={state.submitting}
            />
          </View>
        ) : null}
      </Card>

      <ConfirmModal
        testID="modal-alta"
        visible={state.confirmarAlta}
        title={t('salud.detalle.alta')}
        body={t('salud.detalle.altaConfirmar', { nombre: state.jugador })}
        confirmLabel={t('salud.detalle.alta')}
        cancelLabel={t('salud.detalle.volver')}
        onConfirm={() => void actions.confirmarAlta()}
        onCancel={actions.cancelarAlta}
        loading={state.submitting}
      />
    </Screen>
  );
}

/** Alta o edición de una incidencia (staff). */
export function SaludFormScreen({ route }: SaludScreenProps<'SaludForm'>) {
  const { t, language } = useI18n();
  const select = useSelectTexts();
  const { state, actions } = useSaludFormViewModel(route.params);
  const err = (k: keyof typeof state.errores) => {
    const key = state.errores[k];
    return key ? t(key) : undefined;
  };
  const testID = 'screen-salud-form';
  if (state.cargando) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (state.sinPermiso) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t('salud.errores.sinPermiso')}
          testID="salud-form-bloqueado"
        />
      </Screen>
    );
  }
  const f = state.form;
  return (
    <Screen
      testID={testID}
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-incidencia"
          label={t('common.save')}
          onPress={() => void actions.guardar()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t(state.editando ? 'salud.form.tituloEditar' : 'salud.form.tituloNueva')}
      </AppText>
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="form-error" />
      ) : null}
      {state.jugadorFijo ? null : (
        <SelectField
          testID="select-jugador-salud"
          label={t('salud.form.jugador')}
          value={f.jugador_uid}
          items={state.opciones}
          onChange={(v) => actions.set('jugador_uid', v)}
          placeholder={t('salud.form.elegirJugador')}
          error={err('jugador_uid')}
          {...select}
        />
      )}
      <FilterChips
        testID="salud-tipo"
        label={t('salud.form.tipo')}
        options={TIPOS_SALUD.map((x) => ({ value: x, label: t(`salud.tipos.${x}`) }))}
        selected={f.tipo}
        onSelect={(v) => v && actions.set('tipo', v)}
      />
      <ZonaField
        testID="input-zona"
        label={t('salud.form.zona')}
        zona={f.zona}
        otra={f.zona_otra}
        onZona={(v) => actions.set('zona', v)}
        onOtra={(v) => actions.set('zona_otra', v)}
        error={err('zona')}
        errorOtra={err('zona_otra')}
        opcional={f.tipo === 'enfermedad'}
      />
      <FilterChips
        testID="salud-gravedad"
        label={t('salud.form.gravedad')}
        options={GRAVEDADES.map((x) => ({ value: x, label: t(`salud.gravedades.${x}`) }))}
        selected={f.gravedad}
        onSelect={(v) => v && actions.set('gravedad', v)}
      />
      <TextField
        testID="input-descripcion-salud"
        label={t('salud.form.descripcion')}
        value={f.descripcion}
        onChangeText={(v) => actions.set('descripcion', v)}
        error={err('descripcion')}
        maxLength={2000}
      />
      <DateField
        testID="input-fecha-inicio-salud"
        label={t('salud.form.fechaInicio')}
        value={f.fecha_inicio}
        onChange={(d) => actions.set('fecha_inicio', d)}
        placeholder="—"
        doneLabel={t('common.confirm')}
        language={language}
        error={err('fecha_inicio')}
      />
      <DateField
        testID="input-alta-prevista"
        label={t('salud.form.altaPrevista')}
        value={f.fecha_alta_prevista}
        onChange={(d) => actions.set('fecha_alta_prevista', d)}
        placeholder="—"
        doneLabel={t('common.confirm')}
        language={language}
        error={err('fecha_alta_prevista')}
      />
      <FilterChips
        testID="salud-estado-form"
        label={t('salud.form.estado')}
        options={ESTADOS_SALUD.map((x) => ({ value: x, label: t(`salud.estados.${x}`) }))}
        selected={f.estado}
        onSelect={(v) => v && actions.set('estado', v)}
      />
    </Screen>
  );
}

/** «Mi salud» y «Salud de tus jugadores» (§8.6). */
export function MiSaludScreen() {
  const { t } = useI18n();
  const { state, actions } = useMiSaludViewModel();
  const textoZona = useTextoZona();
  return (
    <Screen testID="screen-mi-salud" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t(state.familiar ? 'salud.mi.tituloFamiliar' : 'salud.mi.titulo')}
      </AppText>
      <AppText variant="caption" tone="muted">
        {t('salud.mi.privada')}
      </AppText>
      {state.puedeReportar ? (
        <Button
          testID="btn-reportar-salud"
          icon="medkit-outline"
          label={t('salud.mi.reportar')}
          onPress={actions.reportar}
        />
      ) : null}
      {state.reportesPendientes.length > 0 ? (
        <Card testID="mi-salud-pendientes">
          {state.reportesPendientes.map((p) => (
            <View key={p.id} style={styles.seguimiento} testID={`reporte-pendiente-${p.id}`}>
              {state.mostrarNombre ? (
                <AppText variant="label">{state.nombre(p.jugador_uid)}</AppText>
              ) : null}
              <AppText>
                {[t(`salud.tipos.${p.tipo}`), textoZona(p.zona)].filter(Boolean).join(' · ')}
              </AppText>
              <PendienteChip label={t('offline.pendiente')} />
            </View>
          ))}
        </Card>
      ) : null}
      {state.cargando ? (
        <LoadingState label={t('common.loading')} />
      ) : state.lista.length === 0 && state.reportesPendientes.length === 0 ? (
        <EmptyState icon="heart-outline" title={t('salud.mi.vacio')} testID="mi-salud-vacio" />
      ) : (
        <Card>
          {state.lista.map((s) => (
            <IncidenciaFila
              key={s.uid}
              salud={s}
              nombre={state.mostrarNombre ? state.nombre(s.jugador_uid) : undefined}
              onPress={() => actions.abrir(s)}
              conProgreso
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

/** Reporte privado de una molestia o lesión (jugador o familiar). */
export function ReportarSaludScreen({ route }: SaludScreenProps<'ReportarSalud'>) {
  const { t } = useI18n();
  const select = useSelectTexts();
  const { state, actions } = useReportarSaludViewModel(route.params);
  const f = state.form;
  return (
    <Screen
      testID="screen-reportar-salud"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-enviar-reporte"
          label={t('salud.reportar.enviar')}
          onPress={() => void actions.guardar()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('salud.reportar.titulo')}
      </AppText>
      <AppText variant="caption" tone="muted">
        {t('salud.mi.privada')}
      </AppText>
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="form-error" />
      ) : null}
      {state.elegirJugador ? (
        <SelectField
          testID="select-jugador-reporte"
          label={t('salud.form.jugador')}
          value={state.jugador}
          items={state.opciones}
          onChange={actions.setJugador}
          placeholder={t('salud.form.elegirJugador')}
          error={state.errores.jugador ? t(state.errores.jugador) : undefined}
          {...select}
        />
      ) : state.errores.jugador ? (
        <AppText tone="error" testID="reporte-error-jugador">
          {t(state.errores.jugador)}
        </AppText>
      ) : null}
      <FilterChips
        testID="reporte-tipo"
        label={t('salud.form.tipo')}
        options={TIPOS_SALUD.map((x) => ({ value: x, label: t(`salud.tipos.${x}`) }))}
        selected={f.tipo}
        onSelect={(v) => v && actions.set('tipo', v)}
      />
      <ZonaField
        testID="input-zona-reporte"
        label={t('salud.form.zona')}
        zona={f.zona}
        otra={f.zona_otra}
        onZona={(v) => actions.set('zona', v)}
        onOtra={(v) => actions.set('zona_otra', v)}
        error={state.errores.zona ? t(state.errores.zona) : undefined}
        errorOtra={state.errores.zona_otra ? t(state.errores.zona_otra) : undefined}
        opcional={f.tipo === 'enfermedad'}
      />
      <FilterChips
        testID="reporte-gravedad"
        label={t('salud.form.gravedad')}
        options={GRAVEDADES.map((x) => ({ value: x, label: t(`salud.gravedades.${x}`) }))}
        selected={f.gravedad}
        onSelect={(v) => v && actions.set('gravedad', v)}
      />
      <TextField
        testID="input-descripcion-reporte"
        label={t('salud.form.descripcion')}
        value={f.descripcion}
        onChangeText={(v) => actions.set('descripcion', v)}
        maxLength={2000}
      />
    </Screen>
  );
}

const ESTADO_TONO: Record<string, ChipTone> = {
  lesion: 'error',
  enfermedad: 'error',
  molestia: 'warning',
  recuperacion: 'warning',
  ok: 'success',
};

/** Ficha del equipo con el estado de salud de cada jugador (§8.9). */
export function FichaEquipoScreen() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const detalle = useDetalleJugador();
  const textoZona = useTextoZona();
  const { state, actions } = useFichaEquipoViewModel();
  return (
    <Screen testID="screen-ficha-equipo" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t('salud.ficha.titulo')}
      </AppText>
      {state.equipo ? <AppText tone="muted">{state.equipo}</AppText> : null}
      {state.cargando ? (
        <LoadingState label={t('common.loading')} />
      ) : state.jugadores.length === 0 ? (
        <EmptyState icon="people-outline" title={t('salud.ficha.vacio')} testID="ficha-vacia" />
      ) : (
        <Card>
          {state.jugadores.map((j) => {
            const contenido = (
              <>
                <Avatar
                  uri={j.persona?.foto_url}
                  name={j.nombre}
                  size={40}
                  accessibilityLabel={j.nombre}
                />
                <View style={styles.flex}>
                  <AppText variant="label">{j.nombre}</AppText>
                  <AppText variant="caption" tone="muted">
                    {detalle(j.persona)}
                  </AppText>
                  {j.molestiasRepetidas.length > 0 ? (
                    <AppText variant="caption" tone="error" testID={`ficha-${j.uid}-molestias`}>
                      ⚠{' '}
                      {t('bienestar.resumen.molestiasRepetidas', {
                        zonas: j.molestiasRepetidas
                          .map((m) => `${textoZona(m.zona)} (${m.veces})`)
                          .join(', '),
                        dias: state.diasMolestias,
                      })}
                    </AppText>
                  ) : null}
                </View>
                <StatusChip
                  label={`${j.salud === 'lesion' ? '● ' : ''}${t(`salud.ficha.estado.${j.salud}`)}`}
                  tone={ESTADO_TONO[j.salud]}
                  testID={`ficha-${j.uid}-salud`}
                />
              </>
            );
            return j.incidencia ? (
              <Pressable
                key={j.uid}
                testID={`ficha-${j.uid}`}
                accessibilityRole="button"
                onPress={() => j.incidencia && actions.abrir(j.incidencia)}
                style={[styles.fila, { borderBottomColor: palette.border }]}
              >
                {contenido}
              </Pressable>
            ) : (
              <View
                key={j.uid}
                testID={`ficha-${j.uid}`}
                style={[styles.fila, { borderBottomColor: palette.border }]}
              >
                {contenido}
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.field,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  botones: { gap: spacing.xs },
  seguimiento: { gap: 2, paddingVertical: spacing.xs },
});
