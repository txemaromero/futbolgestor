import { StyleSheet, View } from 'react-native';

import { useI18n } from '../../i18n';
import { AppText, Button, EmptyState, LoadingState } from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { FormulariosPendientes } from '../bienestar/BienestarSeccion';
import { RespuestaCard } from '../convocatorias/RespuestaCard';
import { EventoCard } from './components';
import {
  useInicioEventosViewModel,
  useTuteladosViewModel,
  type ModoInicio,
} from './useInicioEventosViewModel';

/** Contenido de los bloques de Inicio con eventos (§8.9). */
export function InicioEventos({ modo }: { modo: ModoInicio }) {
  const { t } = useI18n();
  const { state, actions } = useInicioEventosViewModel(modo);
  if (state.loading) return <LoadingState label={t('common.loading')} />;
  return (
    <View style={styles.lista} testID={`inicio-eventos-${modo}`}>
      {state.lista.length === 0 ? (
        <EmptyState
          icon={modo === 'hoy' ? 'today-outline' : 'calendar-outline'}
          title={t(modo === 'hoy' ? 'eventos.inicio.vacioHoy' : 'eventos.inicio.vacio')}
        />
      ) : (
        state.lista.map((e) => (
          <View key={`${e.tipo}_${e.uid}`} style={styles.lista}>
            <EventoCard
              testID={`inicio-evento-${e.uid}`}
              evento={e}
              equipo={state.equipo(e.equipo_uid)}
              hoy={state.ahora}
              onPress={() => actions.abrir(e)}
            />
            {modo === 'siguiente' && e.convocatoria_uid
              ? state.propios.map((j) => (
                  <RespuestaCard
                    key={j}
                    convId={e.convocatoria_uid}
                    jugadorUid={j}
                    mostrarMensaje={false}
                  />
                ))
              : null}
            {modo === 'hoy' && state.pasaLista ? (
              <Button
                testID={`btn-inicio-pase-${e.uid}`}
                icon="checkbox-outline"
                size="field"
                label={t(e.tipo === 'partido' ? 'asistencia.validar' : 'asistencia.pasarLista')}
                onPress={() => actions.paseLista(e)}
              />
            ) : null}
            {modo === 'hoy' && state.pasaLista && e.tipo === 'partido' ? (
              <Button
                testID={`btn-inicio-partido-${e.uid}`}
                variant="secondary"
                icon="football-outline"
                size="field"
                label={t('partido.acceso.vivo')}
                onPress={() => actions.partido(e)}
              />
            ) : null}
          </View>
        ))
      )}
      <Button
        testID={`btn-ver-calendario-${modo}`}
        variant="text"
        icon="calendar-outline"
        label={t('eventos.inicio.verCalendario')}
        onPress={actions.calendario}
      />
    </View>
  );
}

/** Tarjetas del familiar: el próximo evento de cada tutelado. */
export function TuteladosEventos() {
  const { t } = useI18n();
  const { state, actions } = useTuteladosViewModel();
  if (state.loading) return <LoadingState label={t('common.loading')} />;
  if (state.tarjetas.length === 0) {
    return <EmptyState icon="people-circle-outline" title={t('panels.blockEmpty')} />;
  }
  return (
    <View style={styles.lista} testID="inicio-tutelados">
      {state.tarjetas.map((tarjeta) => (
        <View key={tarjeta.uid} style={styles.tarjeta} testID={`tutelado-${tarjeta.uid}`}>
          <AppText variant="label">
            {t('eventos.inicio.tutelado', { nombre: tarjeta.nombre })}
          </AppText>
          {tarjeta.proximo ? (
            <>
              <EventoCard
                testID={`tutelado-evento-${tarjeta.uid}`}
                evento={tarjeta.proximo}
                hoy={state.ahora}
                onPress={() => tarjeta.proximo && actions.abrir(tarjeta.proximo)}
              />
              {tarjeta.proximo.convocatoria_uid ? (
                <RespuestaCard
                  convId={tarjeta.proximo.convocatoria_uid}
                  jugadorUid={tarjeta.uid}
                  mostrarMensaje={false}
                />
              ) : null}
              <FormulariosPendientes jugadores={[tarjeta.uid]} />
            </>
          ) : (
            <AppText variant="caption" tone="muted">
              {t('eventos.inicio.sinEventoTutelado', { nombre: tarjeta.nombre })}
            </AppText>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  lista: { gap: spacing.xs },
  tarjeta: { gap: spacing.xs },
});
