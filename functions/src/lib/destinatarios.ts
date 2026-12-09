import type { Firestore, Query } from 'firebase-admin/firestore';

import { lista } from './detectores';

/**
 * Destinatarios de las notificaciones (§12, ADR-0059): UIDs de Auth de los miembros activos del
 * club, resueltos con las mismas relaciones que usan las reglas (`miembros`):
 * - el jugador: su miembro (`persona_uid`);
 * - su familia: los miembros que lo tienen en `jugadores_tutelados`;
 * - el staff de un equipo: `equipos_entrenador` y `equipos_ayudante`;
 * - los coordinadores: `roles` contiene `coordinador`.
 */

/** Firestore admite como mucho 30 valores en `in` y `array-contains-any`. */
const TROZO = 30;

function trozos<T>(valores: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < valores.length; i += TROZO) out.push(valores.slice(i, i + TROZO));
  return out;
}

interface MiembroLeido {
  uid: string;
  persona_uid: string;
  jugadores_tutelados: string[];
}

async function activos(q: Query): Promise<MiembroLeido[]> {
  const snap = await q.get();
  return snap.docs
    .filter((d) => d.get('estado') === 'activo')
    .map((d) => ({
      uid: d.id,
      persona_uid: String(d.get('persona_uid') ?? ''),
      jugadores_tutelados: lista(d.get('jugadores_tutelados')),
    }));
}

const miembros = (db: Firestore, clubUid: string) => db.collection(`clubs/${clubUid}/miembros`);

async function receptores(
  db: Firestore,
  clubUid: string,
  jugadores: readonly string[],
  incluirJugador: boolean,
): Promise<Map<string, string[]>> {
  const unicos = [...new Set(jugadores)];
  const out = new Map<string, Set<string>>(unicos.map((j) => [j, new Set<string>()]));
  if (unicos.length === 0) return new Map();
  const col = miembros(db, clubUid);
  const lecturas = trozos(unicos).flatMap((t) => [
    ...(incluirJugador ? [activos(col.where('persona_uid', 'in', t))] : []),
    activos(col.where('jugadores_tutelados', 'array-contains-any', t)),
  ]);
  for (const m of (await Promise.all(lecturas)).flat()) {
    if (incluirJugador) out.get(m.persona_uid)?.add(m.uid);
    for (const j of m.jugadores_tutelados) out.get(j)?.add(m.uid);
  }
  return new Map([...out].map(([j, uids]) => [j, [...uids]]));
}

/**
 * Por cada jugador, los UIDs que reciben sus avisos: su propia cuenta (si la tiene) y las de su
 * familia. Un jugador sin nadie con cuenta queda con la lista vacía.
 */
export function jugadoresYFamilias(
  db: Firestore,
  clubUid: string,
  jugadores: readonly string[],
): Promise<Map<string, string[]>> {
  return receptores(db, clubUid, jugadores, true);
}

/** Por cada jugador, solo su familia (avisos de documentos médicos, §8.10). */
export function familiasDe(
  db: Firestore,
  clubUid: string,
  jugadores: readonly string[],
): Promise<Map<string, string[]>> {
  return receptores(db, clubUid, jugadores, false);
}

/** Entrenadores (y, si se pide, ayudantes) de un equipo. */
export async function staffDeEquipo(
  db: Firestore,
  clubUid: string,
  equipoUid: string,
  opciones: { ayudantes: boolean },
): Promise<string[]> {
  const col = miembros(db, clubUid);
  const lecturas = [activos(col.where('equipos_entrenador', 'array-contains', equipoUid))];
  if (opciones.ayudantes) {
    lecturas.push(activos(col.where('equipos_ayudante', 'array-contains', equipoUid)));
  }
  return [...new Set((await Promise.all(lecturas)).flat().map((m) => m.uid))];
}

export async function coordinadores(db: Firestore, clubUid: string): Promise<string[]> {
  const ms = await activos(miembros(db, clubUid).where('roles', 'array-contains', 'coordinador'));
  return ms.map((m) => m.uid);
}

/** «Nombre Apellidos» de unas personas del club (las que no existen no aparecen). */
export async function nombresPersonas(
  db: Firestore,
  clubUid: string,
  personas: readonly string[],
): Promise<Map<string, string>> {
  const unicas = [...new Set(personas)];
  if (unicas.length === 0) return new Map();
  const snaps = await db.getAll(...unicas.map((p) => db.doc(`clubs/${clubUid}/personas/${p}`)));
  const out = new Map<string, string>();
  for (const s of snaps) {
    if (!s.exists) continue;
    const nombre = [s.get('nombre'), s.get('apellidos')].filter(Boolean).join(' ').trim();
    out.set(s.id, nombre || s.id);
  }
  return out;
}
