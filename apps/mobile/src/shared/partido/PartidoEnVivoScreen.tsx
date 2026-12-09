import { StyleSheet, View } from 'react-native';

import { formatDate, useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  FootballPitch,
  InlineNotification,
  LoadingState,
  Screen,
  Stepper,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import type { EventoScreenProps } from '../calendario/navigation';
import {
  AnulacionModal,
  BotonesIncidencias,
  CorreccionModal,
  IncidenciaModal,
  Marcador,
  Timeline,
} from './componentes';
import { LineupEditor } from './LineupEditor';
import { usePartidoEnVivoViewModel } from './usePartidoEnVivoViewModel';

type VM = ReturnType<typeof usePartidoEnVivoViewModel>;

/** Programado: configuración, alineación y lo que falta para poder iniciar (gating). */
function Preparacion({ vm }: { vm: VM }) {
  const { t } = useI18n();
  const { state, actions } = vm;
  const iniciable = state.acciones.includes('iniciar');
  return (
    <>
      {state.permisos.prepara ? (
        <Card title={t('partido.configuracion.titulo')} testID="seccion-configuracion">
          <Stepper
            testID="input-partes"
            label={t('partido.configuracion.partes')}
            value={state.configuracion.partes}
            min={1}
            max={4}
            onChange={actions.setPartes}
            decrementLabel={t('partido.configuracion.menos')}
            incrementLabel={t('partido.configuracion.mas')}
          />
          <Stepper
            testID="input-minutos-parte"
            label={t('partido.configuracion.minutos')}
            value={state.configuracion.minutos_por_parte}
            min={5}
            max={60}
            onChange={actions.setMinutos}
            format={(v) => `${v}'`}
            decrementLabel={t('partido.configuracion.menos')}
            incrementLabel={t('partido.configuracion.mas')}
          />
          {state.configCambiada ? (
            <Button
              testID="btn-guardar-configuracion"
              icon="save-outline"
              label={t('partido.configuracion.guardar')}
              onPress={() => void actions.guardarConfiguracion()}
              loading={state.submitting}
            />
          ) : null}
        </Card>
      ) : null}

      <Card title={t('partido.alineacion.titulo')} testID="seccion-alineacion">
        <AppText testID="alineacion-resumen">
          {[
            state.sistemaNombre ?? t('partido.alineacion.sinSistema'),
            t('partido.alineacion.contador', { n: state.titulares, total: state.requeridos }),
          ].join(' · ')}
        </AppText>
        {state.titulares > 0 && state.marcadoresAlineacion.length > 0 ? (
          <FootballPitch
            testID="alineacion-campo"
            accessibilityLabel={t('partido.alineacion.campo')}
            markers={state.marcadoresAlineacion}
          />
        ) : null}
        {state.permisos.prepara ? (
          <Button
            testID={state.titulares > 0 ? 'btn-edit-lineup' : 'btn-configure-lineup'}
            variant="secondary"
            icon="people-outline"
            label={t(
              state.titulares > 0 ? 'partido.alineacion.editar' : 'partido.alineacion.configurar',
            )}
            onPress={actions.abrirEditor}
          />
        ) : null}
      </Card>

      {state.permisos.registra ? (
        <Card title={t('partido.inicio.titulo')} testID="seccion-inicio">
          {state.bloqueos.map((b) => (
            <View key={b} style={styles.bloqueo} testID={`bloqueo-${b}`}>
              <InlineNotification
                kind="warning"
                message={t(`partido.inicio.bloqueos.${b}`, { n: state.requeridos })}
              />
              {b === 'asistencia' ? (
                <Button
                  testID="btn-validar-asistencia"
                  variant="secondary"
                  icon="checkbox-outline"
                  label={t('asistencia.validar')}
                  onPress={actions.validarAsistencia}
                />
              ) : state.permisos.prepara ? (
                <Button
                  testID={`btn-resolver-${b}`}
                  variant="secondary"
                  icon="people-outline"
                  label={t('partido.alineacion.editar')}
                  onPress={actions.abrirEditor}
                />
              ) : null}
            </View>
          ))}
          <Button
            testID="btn-iniciar-partido"
            size="field"
            icon="play"
            label={t('partido.acciones.iniciar')}
            disabled={!iniciable || state.bloqueos.length > 0}
            onPress={() => actions.accion('iniciar')}
            loading={state.submitting}
            accessibilityHint={
              state.bloqueos.length > 0 ? t('partido.inicio.bloqueado') : undefined
            }
          />
        </Card>
      ) : (
        <AppText tone="muted" testID="partido-sin-empezar">
          {t('partido.sinEmpezar')}
        </AppText>
      )}
    </>
  );
}

/** En juego (staff): pausa de hidratación, partes, incidencias y deshacer. */
function Controles({ vm }: { vm: VM }) {
  const { t } = useI18n();
  const { state, actions } = vm;
  return (
    <Card title={t('partido.controles')} testID="seccion-controles">
      <View style={styles.fila}>
        {state.acciones.includes('pausar') || state.acciones.includes('reanudar') ? (
          <View style={styles.flex}>
            <Button
              testID="btn-hidratacion"
              size="field"
              variant={state.pausado ? 'primary' : 'secondary'}
              icon={state.pausado ? 'play' : 'water-outline'}
              label={t(state.pausado ? 'partido.acciones.reanudar' : 'partido.acciones.pausar')}
              onPress={() => actions.accion(state.pausado ? 'reanudar' : 'pausar')}
              disabled={state.submitting}
            />
          </View>
        ) : null}
        {state.acciones.includes('fin_parte') ? (
          <View style={styles.flex}>
            <Button
              testID="btn-fin-parte"
              size="field"
              variant="secondary"
              icon="flag-outline"
              label={t(
                state.ultimaParte ? 'partido.acciones.finPartido' : 'partido.acciones.finParte',
                { n: state.parte },
              )}
              onPress={() => actions.accion('fin_parte')}
              disabled={state.submitting}
            />
          </View>
        ) : null}
        {state.acciones.includes('iniciar_parte') ? (
          <View style={styles.flex}>
            <Button
              testID="btn-iniciar-parte"
              size="field"
              icon="play"
              label={t('partido.acciones.iniciarParte', { n: state.parte + 1 })}
              onPress={() => actions.accion('iniciar_parte')}
              loading={state.submitting}
            />
          </View>
        ) : null}
      </View>
      {state.registrable ? <BotonesIncidencias vm={vm} /> : null}
      {state.ultima ? (
        <Button
          testID="btn-deshacer"
          variant="text"
          icon="arrow-undo-outline"
          label={t('partido.deshacer.boton', { texto: state.ultima.texto })}
          onPress={actions.pedirDeshacer}
          disabled={state.submitting}
        />
      ) : null}
    </Card>
  );
}

function Plantilla({ state }: { state: VM['state'] }) {
  const { t } = useI18n();
  const grupo = (clave: 'enCampo' | 'banquillo' | 'expulsados') =>
    state[clave].length > 0 ? (
      <View style={styles.grupo} testID={`plantilla-${clave}`}>
        <AppText variant="label">
          {t(`partido.plantilla.${clave}`, { count: state[clave].length })}
        </AppText>
        <AppText variant="caption">
          {state[clave]
            .map((j) =>
              j.amarillas > 0 && clave !== 'expulsados'
                ? t('partido.plantilla.conAmarilla', { nombre: j.texto })
                : j.texto,
            )
            .join(' · ')}
        </AppText>
      </View>
    ) : null;
  return (
    <Card title={t('partido.plantilla.titulo')} testID="seccion-plantilla">
      {grupo('enCampo')}
      {grupo('banquillo')}
      {grupo('expulsados')}
    </Card>
  );
}

function Resumen({ state, onAnular }: { state: VM['state']; onAnular: (uid: string) => void }) {
  const { t, language } = useI18n();
  const p = state.partido;
  if (!p) return null;
  return (
    <Card title={t('partido.resumen.titulo')} testID="resumen-partido">
      <AppText variant="caption" tone="muted" testID="resumen-info">
        {[
          formatDate(language, p.fecha_inicio, 'long'),
          t(`eventos.competiciones.${p.competicion}`),
          p.jornada !== undefined && p.jornada !== null
            ? t('partido.resumen.jornada', { n: p.jornada })
            : '',
          p.lugar,
        ]
          .filter(Boolean)
          .join(' · ')}
      </AppText>
      <AppText variant="label">{t('partido.resumen.goleadores')}</AppText>
      <Timeline
        filas={state.goleadores}
        testID="resumen-goles"
        vacio={t('partido.resumen.sinGoles')}
      />
      <AppText variant="label">{t('partido.timeline.titulo')}</AppText>
      {state.anulaActa ? (
        <AppText variant="caption" tone="muted" testID="resumen-anular-ayuda">
          {t('partido.anularActa.ayuda')}
        </AppText>
      ) : null}
      <Timeline
        filas={state.timelineResumen}
        testID="resumen-timeline"
        vacio={t('partido.timeline.vacio')}
        onAnular={onAnular}
      />
    </Card>
  );
}

/**
 * Partido en vivo (§8.7): todos los miembros con acceso al equipo; el staff lo lleva y el
 * resto lo sigue en solo lectura. Con el acta cerrada muestra el resumen del partido, en el
 * que el coordinador puede anular una incidencia (BL-16).
 */
export function PartidoEnVivoScreen({ route }: EventoScreenProps<'PartidoEnVivo'>) {
  const { t } = useI18n();
  const vm = usePartidoEnVivoViewModel(route.params.uid);
  const { state, actions } = vm;

  if (state.loading) {
    return (
      <Screen testID="screen-partido-en-vivo" edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (!state.partido || state.estado === 'cancelado') {
    return (
      <Screen testID="screen-partido-en-vivo" edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t(state.partido ? 'partido.cancelado' : 'eventos.detalle.noEncontrado')}
          testID="partido-no-disponible"
        />
      </Screen>
    );
  }

  const enJuego = ['en_curso', 'descanso', 'entre_partes'].includes(state.estado);
  const confirmaciones = {
    fin_parte: {
      title: t(state.ultimaParte ? 'partido.confirmar.finPartido' : 'partido.confirmar.finParte', {
        n: state.parte,
      }),
      body: t('partido.confirmar.finParteCuerpo'),
      confirm: t('common.confirm'),
      destructive: false,
    },
    deshacer: {
      title: t('partido.deshacer.titulo'),
      body: state.ultima ? `${state.ultima.minuto} ${state.ultima.texto}` : '',
      confirm: t('partido.deshacer.confirmar'),
      destructive: true,
    },
    acta1: {
      title: t('partido.acta.confirmar1'),
      body: t('partido.acta.cuerpo1', {
        local: state.local,
        visitante: state.visitante,
        golesLocal: state.golesLocal,
        golesVisitante: state.golesVisitante,
      }),
      confirm: t('common.continue'),
      destructive: false,
    },
    acta2: {
      title: t('partido.acta.confirmar2'),
      body: t('partido.acta.cuerpo2'),
      confirm: t('partido.acta.cerrar'),
      destructive: true,
    },
  } as const;
  const c = state.confirmacion ? confirmaciones[state.confirmacion] : null;

  return (
    <Screen testID="screen-partido-en-vivo" edges={['left', 'right']}>
      <Marcador state={state} />
      {state.error && !state.flujo ? (
        <InlineNotification kind="error" message={t(state.error)} testID="partido-error" />
      ) : null}
      {!state.permisos.registra && !state.actaCerrada ? (
        <InlineNotification
          kind="info"
          message={t('partido.seguimiento')}
          testID="banner-seguimiento"
        />
      ) : null}

      {state.estado === 'programado' ? <Preparacion vm={vm} /> : null}
      {state.permisos.registra && enJuego ? <Controles vm={vm} /> : null}
      {enJuego ? <Plantilla state={state} /> : null}

      {state.estado === 'finalizado' && !state.actaCerrada ? (
        <Card title={t('partido.acta.titulo')} testID="seccion-acta">
          <AppText tone="muted">
            {t(state.puedeCerrarActa ? 'partido.acta.revisar' : 'partido.acta.pendiente')}
          </AppText>
          {state.puedeCerrarActa && state.ultima ? (
            <Button
              testID="btn-deshacer"
              variant="text"
              icon="arrow-undo-outline"
              label={t('partido.deshacer.boton', { texto: state.ultima.texto })}
              onPress={actions.pedirDeshacer}
            />
          ) : null}
          {state.puedeCerrarActa ? (
            <Button
              testID="btn-cerrar-acta"
              size="field"
              variant="danger"
              icon="lock-closed-outline"
              label={t('partido.acta.cerrar')}
              onPress={actions.pedirCierreActa}
              disabled={state.submitting}
            />
          ) : null}
        </Card>
      ) : null}

      {state.actaCerrada ? (
        <Resumen state={state} onAnular={actions.abrirAnulacion} />
      ) : state.estado !== 'programado' ? (
        <Card title={t('partido.timeline.titulo')} testID="seccion-timeline">
          {state.cargandoIncidencias ? (
            <LoadingState label={t('common.loading')} />
          ) : (
            <Timeline
              filas={state.timeline}
              testID="timeline"
              vacio={t('partido.timeline.vacio')}
              onCorregir={actions.abrirCorreccion}
            />
          )}
        </Card>
      ) : null}

      <IncidenciaModal vm={vm} />
      <CorreccionModal vm={vm} />
      <AnulacionModal vm={vm} />
      <ConfirmModal
        visible={c !== null}
        testID="modal-confirmar-partido"
        title={c?.title ?? ''}
        body={c?.body}
        confirmLabel={c?.confirm ?? ''}
        cancelLabel={t('common.cancel')}
        destructive={c?.destructive}
        onConfirm={actions.confirmar}
        onCancel={actions.cancelarConfirmacion}
        loading={state.submitting}
      />
      {state.editor ? (
        <LineupEditor {...state.editorParams} onCerrar={actions.cerrarEditor} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fila: { flexDirection: 'row', gap: spacing.xs },
  bloqueo: { gap: spacing.xs },
  grupo: { gap: 2 },
});
