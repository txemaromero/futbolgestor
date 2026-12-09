import { getCountFromServer, where } from 'firebase/firestore';

import type { Bienestar, EstadisticasJugador, Salud } from '../models';
import { cargarBienestarEquipo } from './bienestar.service';
import { cargarEventos, type AlcanceEventos, type EventosRango } from './eventos.service';
import { activeQuery, getEntity, listEntities } from './firestore-base.service';
import { withFirebaseErrors } from './errors';
import { paths } from './paths';

/**
 * Estadísticas (§8.8, RF-006): solo lecturas puntuales; los cálculos viven en `domain/stats`.
 * Cada consulta filtra por lo que las reglas usan para autorizar (ADR-0055):
 * - eventos por equipo (o todo el club para el coordinador), con `asistencia_resumen`;
 * - `estadisticas_jugador`: la propia de cada partido (jugador y familia) o la lista completa
 *   (staff y coordinador);
 * - bienestar y salud por equipo y jugador (staff, el propio jugador y su familia);
 * - formularios de bienestar del club: solo se cuentan en el servidor (agregación `count`).
 */

export type { EventosRango };

/** Entrenamientos y partidos con inicio en `[desde, hasta)` de unos equipos o del club. */
export function cargarEventosEstadisticas(
  clubId: string,
  alcance: AlcanceEventos,
  desde: Date,
  hasta: Date,
): Promise<EventosRango> {
  return cargarEventos(clubId, alcance, desde, hasta);
}

const rutaStats = (clubId: string, partidoUid: string) =>
  `${paths.partido(clubId, partidoUid)}/estadisticas_jugador`;

/** Estadísticas de un jugador en unos partidos (acta cerrada), por partido. */
export async function cargarEstadisticasJugador(
  clubId: string,
  partidoUids: readonly string[],
  jugadorUid: string,
): Promise<Map<string, EstadisticasJugador>> {
  const stats = await Promise.all(
    partidoUids.map((p) => getEntity<EstadisticasJugador>(`${rutaStats(clubId, p)}/${jugadorUid}`)),
  );
  const out = new Map<string, EstadisticasJugador>();
  stats.forEach((s, i) => {
    const partido = partidoUids[i];
    if (s && partido) out.set(partido, s);
  });
  return out;
}

/** Todas las estadísticas de jugador de unos partidos, por partido (staff y coordinador: TA y TR). */
export async function cargarEstadisticasPartidos(
  clubId: string,
  partidoUids: readonly string[],
): Promise<Map<string, EstadisticasJugador[]>> {
  const listas = await Promise.all(
    partidoUids.map((p) => listEntities<EstadisticasJugador>(rutaStats(clubId, p))),
  );
  return new Map(partidoUids.map((p, i) => [p, listas[i] ?? []]));
}

/** Bienestar de un jugador en un equipo desde una fecha (análisis, forma y RPE). */
export function cargarBienestarJugador(
  clubId: string,
  equipoUid: string,
  jugadorUid: string,
  desde: Date,
): Promise<Bienestar[]> {
  return listEntities<Bienestar>(paths.bienestar(clubId), [
    where('equipo_uid', '==', equipoUid),
    where('jugador_uid', '==', jugadorUid),
    where('fecha', '>=', desde),
  ]);
}

/** Incidencias de salud de un jugador en un equipo (lesión activa → riesgo alto). */
export function cargarSaludJugador(
  clubId: string,
  equipoUid: string,
  jugadorUid: string,
): Promise<Salud[]> {
  return listEntities<Salud>(paths.salud(clubId), [
    where('equipo_uid', '==', equipoUid),
    where('jugador_uid', '==', jugadorUid),
  ]);
}

/** Incidencias de salud de unos equipos (staff) o de todo el club (coordinador). */
export async function cargarSaludEquipos(
  clubId: string,
  alcance: AlcanceEventos,
): Promise<Salud[]> {
  if (alcance === 'all') return listEntities<Salud>(paths.salud(clubId));
  const listas = await Promise.all(
    [...new Set(alcance)].map((equipo) =>
      listEntities<Salud>(paths.salud(clubId), [where('equipo_uid', '==', equipo)]),
    ),
  );
  return listas.flat();
}

/** Bienestar de unos equipos desde una fecha (una consulta por equipo: forma del grupo y club). */
export async function cargarBienestarEquipos(
  clubId: string,
  equipos: readonly string[],
  desde: Date,
): Promise<Bienestar[]> {
  const listas = await Promise.all(
    [...new Set(equipos)].map((equipo) => cargarBienestarEquipo(clubId, equipo, desde)),
  );
  return listas.flat();
}

/**
 * Formularios de bienestar enviados por cada equipo con fecha en `[desde, hasta]`: una
 * agregación `count` por equipo (no descarga los documentos).
 */
export async function contarBienestarEquipos(
  clubId: string,
  equipos: readonly string[],
  desde: Date,
  hasta: Date,
): Promise<Map<string, number>> {
  const unicos = [...new Set(equipos)];
  const cuentas = await withFirebaseErrors(() =>
    Promise.all(
      unicos.map(async (equipo) => {
        const snap = await getCountFromServer(
          activeQuery(paths.bienestar(clubId), [
            where('equipo_uid', '==', equipo),
            where('fecha', '>=', desde),
            where('fecha', '<=', hasta),
          ]),
        );
        return snap.data().count;
      }),
    ),
  );
  return new Map(unicos.map((equipo, i) => [equipo, cuentas[i] ?? 0]));
}
