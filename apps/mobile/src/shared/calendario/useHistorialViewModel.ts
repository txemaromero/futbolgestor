import { useMemo, useRef, useState } from 'react';

import { useClub } from '../../contexts/ClubContext';
import { useRole } from '../../contexts/RoleContext';
import { useEquipos, useTemporadas } from '../../coordinator/useClubData';
import {
  equiposDePersona,
  filtrarHistorial,
  rangoHistorial,
  temporadasHistorial,
  type FiltrosHistorial,
} from '../../domain/eventos/calendario';
import { eventosCalendario, type EventoCalendario } from '../../domain/eventos/evento';
import type { TranslationKey } from '../../i18n/types';
import type { Equipo, EventoTipo } from '../../models';
import {
  cargarTramoHistorial,
  type AlcanceEventos,
  type TramoHistorial,
} from '../../services/eventos.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { errorMessageKey } from '../hooks/useSubmit';
import { useEventosNavigation } from './navigation';

const FILTROS_INICIALES: FiltrosHistorial = {
  temporada_uid: null,
  equipo_uid: null,
  tipo: null,
  desde: null,
  hasta: null,
};

const TIPOS: readonly EventoTipo[] = ['entrenamiento', 'partido'];

/**
 * Historial (RF-013): eventos pasados de la temporada activa y de las 2 anteriores, con filtros
 * por temporada, equipo, tipo y rango de fechas. El coordinador ve todo el club; el resto de
 * roles, los equipos donde figuraba con ese rol (ADR-0036).
 *
 * Se carga por tramos (BL-10, ADR-0081): primero los más recientes y, al llegar al final de la
 * lista, los anteriores. El equipo y el tipo filtran ya en la consulta.
 */
export function useHistorialViewModel(hoy: Date = new Date()) {
  const navigation = useEventosNavigation();
  const { clubId, miembro } = useClub();
  const { activeRole } = useRole();
  const temporadas = useTemporadas();
  const [filtros, setFiltros] = useState<FiltrosHistorial>(FILTROS_INICIALES);

  const historial = useMemo(() => temporadasHistorial(temporadas ?? []), [temporadas]);
  // Equipos de las 3 temporadas consultables (una suscripción por temporada).
  const e0 = useEquipos(historial[0]?.uid ?? null);
  const e1 = useEquipos(historial[1]?.uid ?? null);
  const e2 = useEquipos(historial[2]?.uid ?? null);
  const equipos = useMemo<Equipo[]>(
    () => [...(e0 ?? []), ...(e1 ?? []), ...(e2 ?? [])],
    [e0, e1, e2],
  );

  /** Lo que el rol puede consultar (las opciones del filtro de equipo). */
  const visibles = useMemo<AlcanceEventos | null>(() => {
    if (!activeRole || !miembro) return null;
    if (activeRole === 'coordinador') return 'all';
    return equiposDePersona(equipos, activeRole, miembro.persona_uid, miembro.jugadores_tutelados);
  }, [activeRole, miembro, equipos]);
  /** Lo que se consulta: con un equipo elegido, solo ese. */
  const alcance: AlcanceEventos | null =
    visibles && filtros.equipo_uid
      ? visibles === 'all' || visibles.includes(filtros.equipo_uid)
        ? [filtros.equipo_uid]
        : []
      : visibles;
  const tipos = filtros.tipo ? [filtros.tipo] : TIPOS;

  const rango = rangoHistorial(historial, filtros, hoy);
  const clave =
    clubId && alcance && rango
      ? [
          clubId,
          alcance === 'all' ? '*' : [...alcance].sort().join(','),
          tipos.join(','),
          rango.inicio.getTime(),
          rango.fin.getTime(),
        ].join('|')
      : null;
  const cargar = (hasta: Date) =>
    cargarTramoHistorial(clubId ?? '', alcance ?? [], tipos, rango?.inicio ?? hasta, hasta);
  const primero = useAsyncData(clave, () => cargar(rango?.fin ?? new Date(0)));

  // Los tramos siguientes, guardados con la clave de su consulta: al cambiar los filtros dejan
  // de contar sin tener que vaciarlos.
  const [mas, setMas] = useState<{ clave: string; tramos: TramoHistorial[] } | null>(null);
  const [cargandoMas, setCargandoMas] = useState<string | null>(null);
  const [errorMas, setErrorMas] = useState<{ clave: string; error: TranslationKey } | null>(null);
  const enCurso = useRef<string | null>(null);
  const tramos = useMemo(
    () => (primero.data ? [primero.data, ...(mas && mas.clave === clave ? mas.tramos : [])] : []),
    [primero.data, mas, clave],
  );
  const siguiente = tramos.at(-1)?.siguiente ?? null;

  const cargarMas = async () => {
    if (!clave || !siguiente || enCurso.current === clave) return;
    const actual = clave;
    enCurso.current = actual;
    setCargandoMas(actual);
    setErrorMas(null);
    try {
      const tramo = await cargar(siguiente);
      setMas((m) => ({ clave: actual, tramos: [...(m?.clave === actual ? m.tramos : []), tramo] }));
    } catch (e) {
      setErrorMas({ clave: actual, error: errorMessageKey(e) });
    } finally {
      if (enCurso.current === actual) enCurso.current = null;
      setCargandoMas((c) => (c === actual ? null : c));
    }
  };

  const eventos: EventoCalendario[] = useMemo(
    () =>
      filtrarHistorial(
        eventosCalendario(
          tramos.flatMap((t) => t.entrenamientos),
          tramos.flatMap((t) => t.partidos),
        ),
        filtros,
        hoy,
      ),
    // `hoy` es fijo durante la vida de la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tramos, filtros],
  );

  const opcionesEquipo = equipos.filter(
    (e) =>
      (visibles === 'all' || (visibles ?? []).includes(e.uid)) &&
      (!filtros.temporada_uid || e.temporada_uid === filtros.temporada_uid),
  );
  const nombreEquipo = new Map(equipos.map((e) => [e.uid, e.nombre]));
  const cargandoTramo = clave !== null && cargandoMas === clave;
  const errorTramo = errorMas && errorMas.clave === clave ? errorMas.error : null;

  return {
    state: {
      temporadas: historial,
      filtros,
      opcionesEquipo,
      eventos,
      nombreEquipo,
      loading: temporadas === undefined || (clave !== null && primero.loading),
      error: primero.error,
      vacio: rango === null,
      /** Quedan eventos más antiguos por cargar; `desde`: el más antiguo cargado. */
      mas: siguiente ? { desde: siguiente } : null,
      cargandoMas: cargandoTramo,
      errorMas: errorTramo,
      hoy,
    },
    actions: {
      setFiltro: <K extends keyof FiltrosHistorial>(k: K, v: FiltrosHistorial[K]) =>
        setFiltros((f) => ({
          ...f,
          [k]: v,
          ...(k === 'temporada_uid' ? { equipo_uid: null } : {}),
        })),
      quitarFechas: () => setFiltros((f) => ({ ...f, desde: null, hasta: null })),
      abrir: (e: EventoCalendario) =>
        navigation.navigate('EventoDetalle', { tipo: e.tipo, uid: e.uid }),
      /** Los anteriores (al llegar al final de la lista o con el botón). */
      cargarMas: () => {
        if (!cargandoTramo && !errorTramo) void cargarMas();
      },
      /** Reintenta lo que falló: el primer tramo (desde cero) o el siguiente. */
      reintentar: () => {
        if (errorTramo) {
          void cargarMas();
          return;
        }
        setMas(null);
        primero.reload();
      },
    },
  };
}
