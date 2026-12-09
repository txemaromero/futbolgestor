import { useNavigation } from '@react-navigation/native';

import { useClub } from '../../contexts/ClubContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import type { TabNavigation } from '../../coordinator/navigation';
import { useEquipos } from '../../coordinator/useClubData';
import { convocadosDe } from '../../domain/convocatorias/convocatoria';
import { estadoFormulario, sePuedeRellenar, ventana } from '../../domain/bienestar/formularios';
import type { EventoCalendario } from '../../domain/eventos/evento';
import { bienestarId } from '../../domain/ids';
import { inicioDelDia, sumarDias } from '../../domain/intervalos';
import { claveBienestar } from '../../domain/offline/cola';
import type { Bienestar, EventoTipo, FaseBienestar } from '../../models';
import { subscribeBienestarEvento } from '../../services/bienestar.service';
import { useSubscription } from '../hooks/useSubscription';
import { useEventosNavigation } from '../calendario/navigation';
import { useAlcanceRol, useEventosRango } from '../calendario/useEventos';
import {
  useConvocatoria,
  useJugadoresPropios,
  usePermisosEquipo,
  usePersonasPorUid,
} from '../convocatorias/useConvocatoriaDatos';
import { useFormularioJugador } from './useBienestarFormViewModel';

/** Abrir el formulario desde cualquier pestaña (Inicio o una pila): vía la pestaña Calendario. */
export function useAbrirBienestar() {
  const navigation = useNavigation<TabNavigation>();
  return (params: {
    tipo: EventoTipo;
    eventoUid: string;
    fase: FaseBienestar;
    jugadorUid: string;
  }) => navigation.navigate('calendario', { screen: 'BienestarForm', params });
}

/** Jugadores propios que participan en el evento: de su equipo o convocados. */
function useParticipantesPropios(
  evento: Pick<EventoCalendario, 'equipo_uid' | 'convocatoria_uid'>,
) {
  const propios = useJugadoresPropios();
  const personas = usePersonasPorUid();
  const conv = useConvocatoria(evento.convocatoria_uid);
  const convocados = conv && conv.estado !== 'cancelada' ? convocadosDe(conv) : [];
  return propios.filter(
    (uid) => personas.persona(uid)?.equipo_uid === evento.equipo_uid || convocados.includes(uid),
  );
}

/**
 * Sección «Bienestar» del detalle (§8.6): el jugador o su familia ven el estado de cada
 * formulario y lo rellenan; el staff ve cuántos han respondido y abre el resumen.
 */
export function useBienestarSeccionViewModel(evento: EventoCalendario) {
  const { clubId } = useClub();
  const navigation = useEventosNavigation();
  const permisos = usePermisosEquipo(evento.equipo_uid);
  const participantes = useParticipantesPropios(evento);
  const personas = usePersonasPorUid();
  const conv = useConvocatoria(evento.convocatoria_uid);
  const equipos = useEquipos(evento.temporada_uid);
  const registros = useSubscription<Bienestar[]>(
    clubId && permisos.staff ? `${clubId}|bien-sec|${evento.equipo_uid}|${evento.uid}` : null,
    (_k, onData, onError) =>
      subscribeBienestarEvento(clubId ?? '', evento.equipo_uid, evento.uid, onData, onError),
  );
  const total =
    conv && conv.estado !== 'borrador' && conv.estado !== 'cancelada'
      ? convocadosDe(conv).length
      : (equipos?.find((e) => e.uid === evento.equipo_uid)?.jugadores_uids.length ?? 0);
  return {
    state: {
      staff: permisos.staff,
      participantes: permisos.staff ? [] : participantes,
      conPre: (registros ?? []).filter((r) => r.fase === 'pre').length,
      conPost: (registros ?? []).filter((r) => r.fase === 'post').length,
      total,
      cancelado: evento.estado === 'cancelado',
      nombre: personas.nombre,
    },
    actions: {
      resumen: () =>
        navigation.navigate('BienestarResumen', { tipo: evento.tipo, eventoUid: evento.uid }),
    },
  };
}

/** Estado de un formulario (pre o post) de un jugador en un evento. */
export function useEstadoFormularioViewModel(
  evento: EventoCalendario,
  jugadorUid: string,
  fase: FaseBienestar,
  ahora: Date = new Date(),
) {
  const registro = useFormularioJugador(evento.uid, jugadorUid, fase);
  const abrir = useAbrirBienestar();
  const { pendienteDe } = useConnectivity();
  const estado = registro === undefined ? null : estadoFormulario(fase, evento, registro, ahora);
  return {
    estado,
    /** Enviado sin conexión y aún en la cola offline (§13). */
    pendiente: pendienteDe(claveBienestar(bienestarId(evento.uid, jugadorUid, fase))) !== null,
    abreEl: ventana(fase, evento).inicio,
    rellenable: estado !== null && sePuedeRellenar(estado),
    abrir: () => abrir({ tipo: evento.tipo, eventoUid: evento.uid, fase, jugadorUid }),
  };
}

/**
 * Formularios pendientes para Inicio (§8.6 recordatorios, §8.9): eventos de los equipos del
 * usuario con una ventana abierta ahora, por cada jugador propio del equipo.
 */
export function useFormulariosPendientesViewModel(
  soloJugadores?: readonly string[],
  ahora: Date = new Date(),
) {
  const alcance = useAlcanceRol();
  const propios = useJugadoresPropios();
  const personas = usePersonasPorUid();
  const hoy = inicioDelDia(ahora);
  // Pre: eventos que empiezan en las próximas 24 h; post: los que terminaron hace < 24 h.
  const eventos = useEventosRango(alcance, { inicio: sumarDias(hoy, -2), fin: sumarDias(hoy, 2) });
  const jugadores = soloJugadores ?? propios;
  const candidatos = (eventos ?? []).flatMap((e) =>
    e.estado === 'cancelado'
      ? []
      : jugadores
          .filter((j) => personas.persona(j)?.equipo_uid === e.equipo_uid)
          .flatMap((j) =>
            (['pre', 'post'] as FaseBienestar[])
              .filter((fase) => {
                const v = ventana(fase, e);
                return ahora.getTime() >= v.inicio.getTime() && ahora.getTime() < v.fin.getTime();
              })
              .map((fase) => ({ evento: e, jugadorUid: j, fase })),
          ),
  );
  return {
    state: {
      cargando: eventos === undefined || personas.cargando,
      candidatos,
      mostrarNombre: propios.length > 1,
      nombre: personas.nombre,
    },
  };
}
