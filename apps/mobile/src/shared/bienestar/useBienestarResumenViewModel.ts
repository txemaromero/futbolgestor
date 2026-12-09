import { useMemo } from 'react';

import { useClub } from '../../contexts/ClubContext';
import { useRole } from '../../contexts/RoleContext';
import { useEquipos } from '../../coordinator/useClubData';
import { resumenBienestarEvento } from '../../domain/bienestar/resumen';
import { thresholds } from '../../domain/config/thresholds';
import { convocadosDe } from '../../domain/convocatorias/convocatoria';
import { lesionadosActivos } from '../../domain/eventos/conflictos';
import { eventosCalendario } from '../../domain/eventos/evento';
import { sumarDias } from '../../domain/intervalos';
import { eventosConAsistencia } from '../../domain/stats/asistencia';
import type { Bienestar, EventoTipo, Salud } from '../../models';
import {
  cargarBienestarEquipo,
  cargarCiclos,
  subscribeBienestarEvento,
} from '../../services/bienestar.service';
import { cargarEventos } from '../../services/eventos.service';
import { cargarLesionadosClub, subscribeSaludEquipos } from '../../services/salud.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { useSubscription } from '../hooks/useSubscription';
import { useEvento } from '../calendario/useEventos';
import {
  useConvocatoria,
  usePermisosEquipo,
  usePersonasPorUid,
} from '../convocatorias/useConvocatoriaDatos';

const DIAS_HISTORIAL = 28;

/**
 * Resumen de bienestar de un evento para el staff (§8.6): medias del equipo, semáforo Hooper,
 * carga (sRPE) y riesgo por jugador, y alertas (§9.2). La fase del ciclo solo la ve el staff
 * del equipo, nunca el coordinador (ADR-0015).
 */
export function useBienestarResumenViewModel(
  params: { tipo: EventoTipo; eventoUid: string },
  ahora: Date = new Date(),
) {
  const { tipo, eventoUid } = params;
  const { clubId } = useClub();
  const { activeRole } = useRole();
  const { evento } = useEvento(tipo, eventoUid);
  const permisos = usePermisosEquipo(evento?.equipo_uid);
  const conv = useConvocatoria(evento?.convocatoria_uid);
  const equipos = useEquipos(evento?.temporada_uid ?? null);
  const personas = usePersonasPorUid();
  const equipoUid = evento?.equipo_uid ?? null;

  const delEvento = useSubscription<Bienestar[]>(
    clubId && equipoUid && permisos.staff ? `${clubId}|bien-ev|${equipoUid}|${eventoUid}` : null,
    (_k, onData, onError) =>
      subscribeBienestarEvento(clubId ?? '', equipoUid ?? '', eventoUid, onData, onError),
  );
  const salud = useSubscription<Salud[]>(
    clubId && equipoUid && permisos.staff ? `${clubId}|salud|${equipoUid}` : null,
    (_k, onData, onError) =>
      subscribeSaludEquipos(clubId ?? '', [equipoUid ?? ''], onData, onError),
  );
  // Los convocados de otros equipos: su lesión activa sale del resumen de disponibilidad (BL-14).
  const lesionadosClub = useAsyncData(
    clubId && permisos.staff ? `${clubId}|lesionados|${eventoUid}` : null,
    () => cargarLesionadosClub(clubId ?? ''),
  );
  const claveHistorial =
    clubId && equipoUid && permisos.staff ? `${clubId}|hist|${equipoUid}|${eventoUid}` : null;
  const historial = useAsyncData(claveHistorial, () =>
    cargarBienestarEquipo(clubId ?? '', equipoUid ?? '', sumarDias(ahora, -DIAS_HISTORIAL)),
  );
  // Eventos de los últimos 30 días: formularios pendientes (7 días) y asistencia baja (30).
  const eventos = useAsyncData(claveHistorial, async () => {
    const r = await cargarEventos(
      clubId ?? '',
      [equipoUid ?? ''],
      sumarDias(ahora, -thresholds.asistencia.ventanaDias),
      sumarDias(ahora, 1),
    );
    return {
      calendario: eventosCalendario(r.entrenamientos, r.partidos),
      asistencia: eventosConAsistencia(r.entrenamientos, r.partidos),
    };
  });

  const jugadores = useMemo(() => {
    if (conv && conv.estado !== 'borrador' && conv.estado !== 'cancelada')
      return convocadosDe(conv);
    return equipos?.find((e) => e.uid === equipoUid)?.jugadores_uids ?? [];
  }, [conv, equipos, equipoUid]);
  const conPre = (delEvento ?? []).filter((b) => b.fase === 'pre').map((b) => b.jugador_uid);
  // Fase del ciclo: solo el staff del equipo con su rol (el coordinador no la ve, ADR-0015).
  const veCiclo = permisos.staff && activeRole !== 'coordinador';
  const ciclos = useAsyncData(
    clubId && veCiclo && conPre.length > 0
      ? `${clubId}|ciclos|${eventoUid}|${[...conPre].sort().join(',')}`
      : null,
    () => cargarCiclos(clubId ?? '', eventoUid, conPre),
  );

  const resumen = useMemo(() => {
    if (!delEvento) return null;
    // Los del evento en tiempo real sustituyen a los del historial.
    const historico = (historial.data ?? []).filter((b) => b.evento_uid !== eventoUid);
    return resumenBienestarEvento({
      eventoUid,
      jugadores,
      historial: [...historico, ...delEvento],
      ciclos: ciclos.data ?? new Map(),
      lesionados: lesionadosActivos(salud ?? [], lesionadosClub.data ?? []),
      eventos: eventos.data?.calendario ?? [],
      asistencia: eventos.data?.asistencia,
      ahora,
    });
    // `ahora` es fijo durante la vida de la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    delEvento,
    historial.data,
    ciclos.data,
    salud,
    lesionadosClub.data,
    eventos.data,
    jugadores,
    eventoUid,
  ]);

  return {
    state: {
      cargando: evento === undefined || (permisos.staff && delEvento === undefined),
      sinPermiso: Boolean(evento) && !permisos.staff,
      evento: evento ?? null,
      resumen,
      veCiclo,
      nombre: personas.nombre,
    },
  };
}
