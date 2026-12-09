import { Pressable, StyleSheet, View } from 'react-native';

import { formatDateTime, useI18n } from '../../i18n';
import {
  AppText,
  Card,
  EmptyState,
  Icon,
  LoadingState,
  Screen,
  StatusChip,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing, touchTarget } from '../../ui/tokens';
import { ICONO_TIPO } from '../calendario/components';
import { useTituloConvocatoria } from './components';
import { RespuestaCard } from './RespuestaCard';
import {
  useConvocatoriasPendientesViewModel,
  useConvocatoriasRespuestaViewModel,
  useMisConvocatoriasViewModel,
  useResumenConvocatoriaViewModel,
} from './useMisConvocatoriasViewModel';

/** «Mis convocatorias» del jugador y «Convocatorias de tus jugadores» del familiar (§8.9). */
export function MisConvocatoriasScreen() {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const titulo = useTituloConvocatoria();
  const { state, actions } = useMisConvocatoriasViewModel();
  return (
    <Screen testID="screen-mis-convocatorias" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t(state.familiar ? 'convocatorias.mis.tituloFamiliar' : 'convocatorias.mis.titulo')}
      </AppText>
      {state.cargando ? (
        <LoadingState label={t('common.loading')} />
      ) : state.items.length === 0 ? (
        <EmptyState
          icon="mail-outline"
          title={t('convocatorias.mis.vacio')}
          testID="mis-convocatorias-vacio"
        />
      ) : (
        state.items.map(({ conv, estado, jugadores }) => (
          <Card key={conv.uid} testID={`mi-convocatoria-${conv.uid}`}>
            <Pressable
              testID={`abrir-${conv.uid}`}
              accessibilityRole="button"
              accessibilityLabel={`${titulo(conv)}, ${formatDateTime(language, conv.fecha_evento)}`}
              onPress={() => actions.abrir(conv)}
              style={styles.cabecera}
            >
              <Icon name={ICONO_TIPO[conv.evento_tipo]} size={22} color={palette.link} />
              <View style={styles.flex}>
                <AppText variant="label">{titulo(conv)}</AppText>
                <AppText variant="caption" tone="muted">
                  {[formatDateTime(language, conv.fecha_evento), conv.lugar].join(' · ')}
                </AppText>
              </View>
              {estado !== 'publicada' ? (
                <StatusChip label={t(`convocatorias.estados.${estado}`)} />
              ) : null}
              <Icon name="chevron-forward" size={18} color={palette.textMuted} />
            </Pressable>
            <View style={styles.lista}>
              {jugadores.map((j) => (
                <RespuestaCard key={j} convId={conv.uid} jugadorUid={j} />
              ))}
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

/** Bloque «Convocatorias pendientes» del Inicio del jugador. */
export function ConvocatoriasPendientes() {
  const { t, language } = useI18n();
  const titulo = useTituloConvocatoria();
  const { state, actions } = useConvocatoriasPendientesViewModel();
  if (state.cargando) return <LoadingState label={t('common.loading')} />;
  if (state.abiertas.length === 0) {
    return (
      <EmptyState
        icon="mail-outline"
        title={t('convocatorias.inicio.vacio')}
        testID="pendientes-vacio"
      />
    );
  }
  return (
    <View style={styles.lista} testID="inicio-convocatorias-pendientes">
      {state.abiertas.map((c) => (
        <View key={c.uid} style={styles.lista}>
          <Pressable
            testID={`pendiente-abrir-${c.uid}`}
            accessibilityRole="button"
            onPress={() => actions.abrir(c)}
            style={styles.cabecera}
          >
            <View style={styles.flex}>
              <AppText variant="label">{titulo(c)}</AppText>
              <AppText variant="caption" tone="muted">
                {formatDateTime(language, c.fecha_evento)}
              </AppText>
            </View>
          </Pressable>
          {state.jugadores
            .filter((j) => c.jugadores_uids.includes(j) || c.jugadores_externos_uids.includes(j))
            .map((j) => (
              <RespuestaCard key={j} convId={c.uid} jugadorUid={j} mostrarMensaje={false} />
            ))}
        </View>
      ))}
    </View>
  );
}

function ResumenFila({ convId, onPress }: { convId: string | undefined; onPress: () => void }) {
  const { t, language } = useI18n();
  const titulo = useTituloConvocatoria();
  const { conv, resumen, porcentaje } = useResumenConvocatoriaViewModel(convId);
  if (!conv) return null;
  return (
    <Pressable
      testID={`resumen-${conv.uid}`}
      accessibilityRole="button"
      onPress={onPress}
      style={styles.cabecera}
    >
      <View style={styles.flex}>
        <AppText variant="label">{titulo(conv)}</AppText>
        <AppText variant="caption" tone="muted">
          {formatDateTime(language, conv.fecha_evento)}
        </AppText>
      </View>
      {conv.estado === 'borrador' ? (
        <StatusChip label={t('convocatorias.estados.borrador')} />
      ) : resumen ? (
        <AppText testID={`resumen-${conv.uid}-valor`}>
          {t('convocatorias.inicio.respuestas', {
            respondidos: resumen.respondidos,
            total: resumen.total,
          })}{' '}
          ({porcentaje})
        </AppText>
      ) : null}
    </Pressable>
  );
}

/** Bloque «Convocatorias y respuestas» del Inicio del entrenador. */
export function ConvocatoriasRespuesta() {
  const { t } = useI18n();
  const { state, actions } = useConvocatoriasRespuestaViewModel();
  if (state.cargando) return <LoadingState label={t('common.loading')} />;
  if (state.eventos.length === 0) {
    return (
      <EmptyState
        icon="people-outline"
        title={t('convocatorias.inicio.vacio')}
        testID="respuestas-vacio"
      />
    );
  }
  return (
    <View style={styles.lista} testID="inicio-convocatorias-respuesta">
      {state.eventos.map((e) => (
        <ResumenFila
          key={e.uid}
          convId={e.convocatoria_uid}
          onPress={() => actions.panel(e.tipo, e.uid)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.min,
  },
  flex: { flex: 1 },
  lista: { gap: spacing.xs },
});
