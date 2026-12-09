import { StyleSheet, View } from 'react-native';

import type { EventoCalendario } from '../../domain/eventos/evento';
import { formatDateTime, useI18n } from '../../i18n';
import type { FaseBienestar } from '../../models';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PendienteChip,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { useTextosEvento } from '../calendario/components';
import {
  useBienestarSeccionViewModel,
  useEstadoFormularioViewModel,
  useFormulariosPendientesViewModel,
} from './useBienestarSeccionViewModel';

/** Una fila: «Bienestar previo · Pendiente [Rellenar]». */
function FormularioFila({
  evento,
  jugadorUid,
  fase,
  soloPendiente,
  etiqueta,
}: {
  evento: EventoCalendario;
  jugadorUid: string;
  fase: FaseBienestar;
  /** En Inicio solo se muestra si está abierto y sin rellenar. */
  soloPendiente?: boolean;
  etiqueta?: string;
}) {
  const { t, language } = useI18n();
  const vm = useEstadoFormularioViewModel(evento, jugadorUid, fase);
  if (!vm.estado) return null;
  if (soloPendiente && (vm.estado !== 'abierto' || vm.pendiente)) return null;
  const id = `form-${fase}-${evento.uid}-${jugadorUid}`;
  const texto =
    vm.estado === 'pronto'
      ? t('bienestar.estados.pronto', { fecha: formatDateTime(language, vm.abreEl) })
      : t(`bienestar.estados.${vm.estado}`);
  return (
    <View style={styles.fila} testID={id}>
      <View style={styles.flex}>
        <AppText variant="label">{etiqueta ?? t(`bienestar.fases.${fase}`)}</AppText>
        <AppText variant="caption" tone="muted" testID={`${id}-estado`}>
          {texto}
        </AppText>
        {vm.pendiente ? (
          <PendienteChip label={t('offline.pendiente')} testID={`${id}-pendiente`} />
        ) : null}
      </View>
      {vm.rellenable && !vm.pendiente ? (
        <Button
          testID={`${id}-abrir`}
          icon={vm.estado === 'editable' ? 'create-outline' : 'clipboard-outline'}
          label={t(
            vm.estado === 'editable' ? 'bienestar.seccion.editar' : 'bienestar.seccion.rellenar',
          )}
          onPress={vm.abrir}
        />
      ) : null}
    </View>
  );
}

/** Sección «Bienestar» del detalle del evento (§8.6). */
export function BienestarSeccion({ evento }: { evento: EventoCalendario }) {
  const { t } = useI18n();
  const { state, actions } = useBienestarSeccionViewModel(evento);
  if (state.cancelado) return null;
  if (state.staff) {
    return (
      <Card title={t('eventos.detalle.bienestar')} testID="seccion-bienestar">
        <View style={styles.lista}>
          <AppText testID="bienestar-respondidos">
            {t('bienestar.seccion.resumenStaff', {
              pre: state.conPre,
              post: state.conPost,
              total: state.total,
            })}
          </AppText>
          <Button
            testID="btn-resumen-bienestar"
            icon="pulse-outline"
            label={t('bienestar.seccion.ver')}
            onPress={actions.resumen}
          />
        </View>
      </Card>
    );
  }
  if (state.participantes.length === 0) return null;
  return (
    <Card title={t('eventos.detalle.bienestar')} testID="seccion-bienestar">
      <View style={styles.lista}>
        {state.participantes.map((uid) => (
          <View key={uid} style={styles.lista}>
            {state.participantes.length > 1 ? (
              <AppText variant="label">{state.nombre(uid)}</AppText>
            ) : null}
            <FormularioFila evento={evento} jugadorUid={uid} fase="pre" />
            <FormularioFila evento={evento} jugadorUid={uid} fase="post" />
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Bloque «Formularios de bienestar pendientes» de Inicio (jugador y familiar). */
export function FormulariosPendientes({ jugadores }: { jugadores?: readonly string[] }) {
  const { t } = useI18n();
  const textos = useTextosEvento();
  const { state } = useFormulariosPendientesViewModel(jugadores);
  if (state.cargando) return <LoadingState label={t('common.loading')} />;
  if (state.candidatos.length === 0) {
    return jugadores ? null : (
      <EmptyState
        icon="clipboard-outline"
        title={t('bienestar.inicio.vacio')}
        testID="pendientes-bienestar-vacio"
      />
    );
  }
  return (
    <View style={styles.lista} testID="inicio-bienestar">
      {state.candidatos.map((c) => (
        <FormularioFila
          key={`${c.evento.uid}-${c.jugadorUid}-${c.fase}`}
          evento={c.evento}
          jugadorUid={c.jugadorUid}
          fase={c.fase}
          soloPendiente
          etiqueta={[
            t('bienestar.inicio.pendiente', {
              fase: t(`bienestar.fases.${c.fase}`),
              titulo: textos.titulo(c.evento),
            }),
            state.mostrarNombre ? state.nombre(c.jugadorUid) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  lista: { gap: spacing.xs },
});
