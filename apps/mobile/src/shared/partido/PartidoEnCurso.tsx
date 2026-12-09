import { useNavigation } from '@react-navigation/native';
import { StyleSheet, View } from 'react-native';

import type { TabNavigation } from '../../coordinator/navigation';
import { eventosDelDia } from '../../domain/eventos/calendario';
import { estaEnCurso, type EventoCalendario } from '../../domain/eventos/evento';
import { inicioDelDia, sumarDias } from '../../domain/intervalos';
import { useI18n } from '../../i18n';
import { AppText, Button, EmptyState, LoadingState } from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { EventoCard } from '../calendario/components';
import { useAlcanceRol, useEquiposActivos, useEventosRango } from '../calendario/useEventos';

/** Bloque «Partido en curso» de Inicio (§8.9): los partidos de hoy que se están jugando. */
export function usePartidoEnCursoViewModel(ahora: Date = new Date()) {
  const navigation = useNavigation<TabNavigation>();
  const alcance = useAlcanceRol();
  const hoy = inicioDelDia(ahora);
  const eventos = useEventosRango(alcance, { inicio: hoy, fin: sumarDias(hoy, 1) });
  const equipos = useEquiposActivos();
  const nombres = new Map((equipos ?? []).map((e) => [e.uid, e.nombre]));
  const lista = (eventos ? eventosDelDia(eventos, ahora) : []).filter(
    (e) => e.tipo === 'partido' && estaEnCurso(e),
  );
  return {
    state: {
      loading: eventos === undefined,
      lista,
      ahora,
      equipo: (uid: string) => nombres.get(uid),
    },
    actions: {
      abrir: (e: EventoCalendario) =>
        navigation.navigate('calendario', { screen: 'PartidoEnVivo', params: { uid: e.uid } }),
    },
  };
}

export function PartidoEnCurso() {
  const { t } = useI18n();
  const { state, actions } = usePartidoEnCursoViewModel();
  if (state.loading) return <LoadingState label={t('common.loading')} />;
  if (state.lista.length === 0) {
    return (
      <EmptyState
        icon="football-outline"
        title={t('partido.inicio.ninguno')}
        testID="partido-en-curso-vacio"
      />
    );
  }
  return (
    <View style={styles.lista} testID="partido-en-curso">
      {state.lista.map((e) => (
        <View key={e.uid} style={styles.lista}>
          <EventoCard
            testID={`partido-en-curso-${e.uid}`}
            evento={e}
            equipo={state.equipo(e.equipo_uid)}
            hoy={state.ahora}
            onPress={() => actions.abrir(e)}
          />
          {e.marcador ? (
            <AppText variant="subtitle" testID={`partido-en-curso-marcador-${e.uid}`}>
              {t('partido.inicio.marcador', { propio: e.marcador.propio, rival: e.marcador.rival })}
            </AppText>
          ) : null}
          <Button
            testID={`btn-seguir-partido-${e.uid}`}
            size="field"
            icon="radio-outline"
            label={t('partido.acceso.vivo')}
            onPress={() => actions.abrir(e)}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  lista: { gap: spacing.xs },
});
