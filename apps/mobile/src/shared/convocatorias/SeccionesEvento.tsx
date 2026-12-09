import { StyleSheet, View } from 'react-native';

import { formatDateTime, useI18n } from '../../i18n';
import type { Entrenamiento, EventoTipo, Partido } from '../../models';
import {
  AppText,
  Button,
  Card,
  InlineNotification,
  LoadingState,
  StatusChip,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { RespuestaCard } from './RespuestaCard';
import {
  useAsistenciaPropiaViewModel,
  useAsistenciaSeccionViewModel,
  useConvocatoriaSeccionViewModel,
} from './useSeccionesEventoViewModel';

/** Sección «Convocatoria» del detalle del evento (§8.4). */
export function ConvocatoriaSeccion({
  evento,
}: {
  evento: {
    tipo: EventoTipo;
    uid: string;
    equipo_uid: string;
    estado: string;
    convocatoria_uid?: string;
  };
}) {
  const { t } = useI18n();
  const { state, actions } = useConvocatoriaSeccionViewModel(evento);

  if (!state.staff) {
    if (!state.conv || state.conv.estado === 'borrador' || state.propios.length === 0) return null;
    return (
      <Card title={t('eventos.detalle.convocatoria')} testID="seccion-convocatoria">
        <View style={styles.lista}>
          {state.propios.map((uid) => (
            <RespuestaCard key={uid} convId={state.conv?.uid} jugadorUid={uid} />
          ))}
        </View>
      </Card>
    );
  }

  return (
    <Card title={t('eventos.detalle.convocatoria')} testID="seccion-convocatoria">
      {state.cargando ? (
        <LoadingState label={t('common.loading')} />
      ) : !state.conv ? (
        <View style={styles.lista}>
          <AppText tone="muted">{t('convocatorias.seccion.sinConvocatoria')}</AppText>
          {state.puedeCrear ? (
            <Button
              testID="btn-crear-convocatoria"
              icon="people-outline"
              label={t('convocatorias.seccion.crear')}
              onPress={actions.crear}
            />
          ) : null}
        </View>
      ) : (
        <View style={styles.lista}>
          <View style={styles.fila}>
            {state.estado ? (
              <StatusChip
                label={t(`convocatorias.estados.${state.estado}`)}
                testID="convocatoria-estado"
              />
            ) : null}
          </View>
          {state.estado === 'borrador' ? (
            <AppText variant="caption" tone="muted">
              {t('convocatorias.seccion.borrador')}
            </AppText>
          ) : state.resumen ? (
            <AppText testID="convocatoria-resumen">
              {t('convocatorias.seccion.resumen', {
                respondidos: state.resumen.respondidos,
                total: state.resumen.total,
                porcentaje: state.porcentaje,
              })}
            </AppText>
          ) : null}
          <View style={styles.botones}>
            {state.conv.estado !== 'borrador' ? (
              <Button
                testID="btn-ver-respuestas"
                icon="list-outline"
                label={t('convocatorias.seccion.verRespuestas')}
                onPress={actions.panel}
              />
            ) : null}
            {state.puedeEditar ? (
              <Button
                testID="btn-editar-convocatoria"
                variant="secondary"
                icon="create-outline"
                label={t('convocatorias.seccion.editar')}
                onPress={actions.editar}
              />
            ) : null}
          </View>
        </View>
      )}
    </Card>
  );
}

function AsistenciaPropia({
  tipo,
  eventoUid,
  jugadorUid,
}: {
  tipo: EventoTipo;
  eventoUid: string;
  jugadorUid: string;
}) {
  const { t } = useI18n();
  const { registro, nombre } = useAsistenciaPropiaViewModel(tipo, eventoUid, jugadorUid);
  if (!registro) return null;
  return (
    <AppText testID={`asistencia-propia-${jugadorUid}`}>
      {t('asistencia.tuya', {
        nombre,
        estado: [
          t(`asistencia.estados.${registro.estado}`),
          registro.motivo ? t(`asistencia.motivos.${registro.motivo}`) : null,
        ]
          .filter(Boolean)
          .join(' · '),
      })}
    </AppText>
  );
}

/** Sección «Asistencia» (§8.5): el staff pasa lista o valida; el jugador ve la suya. */
export function AsistenciaSeccion({
  tipo,
  doc,
}: {
  tipo: EventoTipo;
  doc: Entrenamiento | Partido;
}) {
  const { t, language } = useI18n();
  const { state, actions } = useAsistenciaSeccionViewModel(tipo, doc);

  if (!state.staff) {
    if (state.propios.length === 0) return null;
    return (
      <View style={styles.lista} testID="seccion-asistencia-propia">
        {state.propios.map((uid) => (
          <AsistenciaPropia key={uid} tipo={tipo} eventoUid={doc.uid} jugadorUid={uid} />
        ))}
      </View>
    );
  }
  if (!state.disponible) return null;

  return (
    <Card title={t('eventos.detalle.asistencia')} testID="seccion-asistencia">
      <View style={styles.lista}>
        {state.esPartido ? (
          state.validada ? (
            <StatusChip
              label={`✓ ${t('asistencia.validada')}`}
              tone="success"
              testID="asistencia-validada"
            />
          ) : (
            <InlineNotification
              kind="info"
              message={t('asistencia.pendienteValidar')}
              testID="asistencia-pendiente"
            />
          )
        ) : state.registradoEn ? (
          <AppText testID="asistencia-registrada">
            {t('asistencia.registrado', {
              fecha: formatDateTime(language, state.registradoEn),
              nombre: state.registradoPor ?? '—',
            })}
          </AppText>
        ) : null}
        <Button
          testID="btn-pasar-lista"
          icon="checkbox-outline"
          size="field"
          label={t(
            state.esPartido
              ? 'asistencia.validar'
              : state.registradoEn
                ? 'asistencia.editar'
                : 'asistencia.pasarLista',
          )}
          onPress={actions.pasarLista}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  lista: { gap: spacing.xs },
  fila: { flexDirection: 'row', gap: spacing.xs },
  botones: { gap: spacing.xs },
});
