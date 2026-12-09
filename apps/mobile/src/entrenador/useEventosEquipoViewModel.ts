import { useMemo, useState } from 'react';

import { useClub } from '../contexts/ClubContext';
import { useNotifications } from '../contexts/NotificationContext';
import { listaDeEquipo } from '../domain/eventos/calendario';
import type { EventoCalendario } from '../domain/eventos/evento';
import { sumarDias } from '../domain/intervalos';
import type { EventoTipo } from '../models';
import { useEventosNavigation } from '../shared/calendario/navigation';
import { useEquiposActivos, useEventosRango } from '../shared/calendario/useEventos';
import { useEquipoActivo } from './EquipoActivo';

/** Nombre de cada equipo del entrenador (temporada activa). */
function useNombresEquipos(): Map<string, string> {
  const equipos = useEquiposActivos();
  return useMemo(() => new Map((equipos ?? []).map((e) => [e.uid, e.nombre])), [equipos]);
}

/** Selector de equipo activo del entrenador (§8.9). */
export function useEquipoActivoViewModel() {
  const { equipoUid, equipos, elegir } = useEquipoActivo();
  const nombres = useNombresEquipos();
  const { showProfileNotification } = useNotifications();
  return {
    state: {
      equipoUid,
      opciones: equipos.map((uid) => ({ value: uid, label: nombres.get(uid) ?? uid })),
    },
    actions: {
      elegir: (uid: string) => {
        elegir(uid);
        showProfileNotification({
          kind: 'success',
          messageKey: 'eventos.equipoActivo.elegido',
          params: { equipo: nombres.get(uid) ?? uid },
        });
      },
    },
  };
}

/**
 * Entrenamientos o partidos del equipo activo en la temporada (§8.3), con el toggle «Ocultar
 * pasados» y el badge «En curso» en los partidos que se están jugando.
 */
export function useEventosEquipoViewModel(tipo: EventoTipo, hoy: Date = new Date()) {
  const navigation = useEventosNavigation();
  const { temporada } = useClub();
  const { equipoUid } = useEquipoActivo();
  const nombres = useNombresEquipos();
  const [ocultarPasados, setOcultarPasados] = useState(true);

  const rango = temporada
    ? { inicio: temporada.fecha_inicio, fin: sumarDias(temporada.fecha_fin, 1) }
    : null;
  const eventos = useEventosRango(equipoUid ? [equipoUid] : null, rango);
  const lista: EventoCalendario[] =
    eventos && equipoUid
      ? listaDeEquipo(eventos, { equipoUid, tipo, ocultarPasados, ahora: hoy })
      : [];

  return {
    state: {
      tipo,
      equipoUid,
      equipo: equipoUid ? (nombres.get(equipoUid) ?? null) : null,
      ocultarPasados,
      lista,
      loading: Boolean(equipoUid && rango) && eventos === undefined,
      error: eventos === null && Boolean(equipoUid && rango),
      sinTemporada: !temporada,
      hoy,
    },
    actions: {
      setOcultarPasados,
      abrir: (e: EventoCalendario) =>
        navigation.navigate('EventoDetalle', { tipo: e.tipo, uid: e.uid }),
      nuevo: () =>
        navigation.navigate(tipo === 'partido' ? 'PartidoForm' : 'EntrenamientoForm', {
          equipoUid: equipoUid ?? undefined,
        }),
    },
  };
}
