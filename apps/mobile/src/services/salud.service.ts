import { collection, doc, getDocs, where, writeBatch, type Unsubscribe } from 'firebase/firestore';

import type { AppError } from '../domain/errors';
import { getDb } from '../firebase';
import type { Disponibilidad, NewEntity, Salud, SeguimientoSalud } from '../models';
import { withFirebaseErrors } from './errors';
import {
  activeQuery,
  conNulos,
  createDoc,
  docRef,
  getEntity,
  subscribeEntities,
  subscribeEntity,
  unirSuscripciones,
  updateFields,
  writeCreate,
  writeUpdate,
} from './firestore-base.service';
import { paths } from './paths';

/**
 * Salud (§8.6, RU-04): incidencias por equipo (staff y coordinador) o por jugador (él mismo y
 * su familia), reporte privado, edición y revisión del staff, seguimiento con % de progreso y
 * alta. Las reglas autorizan cada lectura por equipo o por jugador (consultas por igualdad).
 */

/** Sin revisar de todo el club (coordinador) o de unos equipos (staff, una consulta por equipo). */
export function subscribeSaludSinRevisar(
  clubId: string,
  alcance: readonly string[] | 'all',
  onData: (incidencias: Salud[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  const sinRevisar = where('revisada', '==', false);
  if (alcance === 'all') {
    return subscribeEntities<Salud>(paths.salud(clubId), [sinRevisar], onData, onError);
  }
  return unirSuscripciones<Salud>(
    alcance,
    (equipo, cb) =>
      subscribeEntities<Salud>(
        paths.salud(clubId),
        [where('equipo_uid', '==', equipo), sinRevisar],
        cb,
        onError,
      ),
    onData,
  );
}

/** Todas las incidencias del club (coordinador) o de unos equipos (staff). */
export function subscribeSaludEquipos(
  clubId: string,
  alcance: readonly string[] | 'all',
  onData: (incidencias: Salud[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  if (alcance === 'all') return subscribeEntities<Salud>(paths.salud(clubId), [], onData, onError);
  return unirSuscripciones<Salud>(
    alcance,
    (equipo, cb) =>
      subscribeEntities<Salud>(
        paths.salud(clubId),
        [where('equipo_uid', '==', equipo)],
        cb,
        onError,
      ),
    onData,
  );
}

/** Incidencias de unos jugadores (él mismo o los tutelados del familiar). */
export function subscribeSaludJugadores(
  clubId: string,
  jugadores: readonly string[],
  onData: (incidencias: Salud[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return unirSuscripciones<Salud>(
    jugadores,
    (jugador, cb) =>
      subscribeEntities<Salud>(
        paths.salud(clubId),
        [where('jugador_uid', '==', jugador)],
        cb,
        onError,
      ),
    onData,
  );
}

export function subscribeIncidencia(
  clubId: string,
  saludId: string,
  onData: (salud: Salud | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntity<Salud>(`${paths.salud(clubId)}/${saludId}`, onData, onError);
}

export function subscribeSeguimiento(
  clubId: string,
  saludId: string,
  onData: (seguimiento: SeguimientoSalud[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntities<SeguimientoSalud>(
    paths.seguimiento(clubId, saludId),
    [],
    onData,
    onError,
  );
}

export type DatosSalud = Pick<
  Salud,
  | 'jugador_uid'
  | 'equipo_uid'
  | 'tipo'
  | 'zona'
  | 'gravedad'
  | 'descripcion'
  | 'fecha_inicio'
  | 'fecha_alta_prevista'
  | 'estado'
>;

/** ID de un reporte nuevo: lo fija la cola offline para que el reenvío no lo duplique. */
export function nuevoIdSalud(clubId: string): string {
  return doc(collection(getDb(), paths.salud(clubId))).id;
}

/**
 * Reporte privado del jugador o de su familia (§8.6): activa y sin revisar, para el staff. El
 * entrenador recibe el aviso de lesiones sin revisar (ADR-0043). Con `id` (cola offline) es
 * idempotente: si ya se creó en un envío anterior, no se vuelve a escribir.
 */
export async function reportarIncidencia(
  clubId: string,
  actorUid: string,
  datos: Pick<Salud, 'jugador_uid' | 'equipo_uid' | 'tipo' | 'zona' | 'gravedad' | 'descripcion'>,
  reportadoPor: string,
  hoy: Date,
  id?: string,
): Promise<string> {
  const salud: NewEntity<Salud> = {
    ...datos,
    fecha_inicio: hoy,
    estado: 'activa',
    reportado_por: reportadoPor,
    revisada: false,
  };
  try {
    return await createDoc<Salud>(paths.salud(clubId), salud, actorUid, id);
  } catch (error) {
    // Reescribir un reporte ya creado es una edición, que las reglas no permiten al jugador:
    // si el documento existe y es este reporte, el envío anterior llegó.
    if (!id || (error as { code?: unknown }).code !== 'permission-denied') throw error;
    const existente = await getEntity<Salud>(`${paths.salud(clubId)}/${id}`).catch(() => null);
    if (existente?.jugador_uid === datos.jugador_uid && existente.reportado_por === reportadoPor) {
      return id;
    }
    throw error;
  }
}

const OPCIONALES = ['zona', 'descripcion', 'fecha_alta_prevista', 'fecha_alta'] as const;

/** Alta o edición por el staff: queda revisada. */
export async function guardarIncidencia(
  clubId: string,
  actorUid: string,
  saludId: string | null,
  datos: DatosSalud & { fecha_alta?: Date | null },
  reportadoPor: string,
): Promise<string> {
  if (saludId) {
    // El jugador no cambia (las reglas lo exigen): se reescribe el mismo valor.
    await updateFields(
      `${paths.salud(clubId)}/${saludId}`,
      { ...conNulos(datos, [...OPCIONALES]), revisada: true },
      actorUid,
    );
    return saludId;
  }
  return createDoc<Salud>(
    paths.salud(clubId),
    { ...datos, reportado_por: reportadoPor, revisada: true },
    actorUid,
  );
}

/** Marca como revisada una incidencia reportada por el jugador, la familia o el pase de lista. */
export async function revisarIncidencia(
  clubId: string,
  actorUid: string,
  saludId: string,
): Promise<void> {
  await updateFields(`${paths.salud(clubId)}/${saludId}`, { revisada: true }, actorUid);
}

/** Alta: estado `alta`, fecha de hoy y revisada. */
export async function darAlta(
  clubId: string,
  actorUid: string,
  saludId: string,
  hoy: Date,
): Promise<void> {
  await updateFields(
    `${paths.salud(clubId)}/${saludId}`,
    { estado: 'alta', fecha_alta: hoy, revisada: true },
    actorUid,
  );
}

/**
 * Seguimiento (sesión, nota y % de progreso). En el mismo batch, una incidencia activa pasa a
 * «en recuperación» al registrar progreso y queda revisada.
 */
export async function anadirSeguimiento(
  clubId: string,
  actorUid: string,
  salud: Pick<Salud, 'uid' | 'estado'>,
  datos: { nota: string; progreso_pct: number; registrado_por: string },
  hoy: Date,
): Promise<void> {
  await withFirebaseErrors(async () => {
    const batch = writeBatch(getDb());
    const seguimiento: NewEntity<SeguimientoSalud> = { fecha: hoy, ...datos };
    writeCreate(
      batch,
      doc(collection(getDb(), paths.seguimiento(clubId, salud.uid))),
      seguimiento,
      actorUid,
    );
    writeUpdate(
      batch,
      docRef(`${paths.salud(clubId)}/${salud.uid}`),
      {
        revisada: true,
        ...(salud.estado === 'activa' && datos.progreso_pct > 0
          ? { estado: 'en_recuperacion' }
          : {}),
      },
      actorUid,
    );
    await batch.commit();
  });
}

/**
 * Jugadores del club con una lesión activa según su resumen de disponibilidad (BL-14,
 * ADR-0083): el staff no puede leer la salud de otros equipos, pero sí este resumen. Si falla
 * (sin conexión), lista vacía: es un aviso de más, no debe impedir convocar.
 */
export async function cargarLesionadosClub(clubId: string): Promise<string[]> {
  try {
    // El resumen no tiene campos de auditoría ni borrado lógico.
    const snap = await getDocs(
      activeQuery(paths.disponibilidad(clubId), [where('lesion_activa', '==', true)], {
        includeDeleted: true,
      }),
    );
    return snap.docs.map((d) => (d.data() as Partial<Disponibilidad>).jugador_uid ?? d.id);
  } catch {
    return [];
  }
}
