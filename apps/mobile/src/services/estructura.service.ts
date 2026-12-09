import { runTransaction, where, writeBatch, type Unsubscribe } from 'firebase/firestore';

import { AppError } from '../domain/errors';
import { semillasPendientes } from '../domain/coordinador/sistemas';
import {
  planActivacion,
  planCopiaEstructura,
  slugTemporada,
} from '../domain/coordinador/temporadas';
import { getDb } from '../firebase';
import type {
  Categoria,
  Division,
  Equipo,
  NewEntity,
  Recurso,
  SistemaJuego,
  Temporada,
} from '../models';
import { writeAudit } from './auditoria.service';
import { withFirebaseErrors } from './errors';
import {
  conNulos,
  createDoc,
  docRef,
  listEntities,
  softDelete,
  subscribeEntities,
  updateDoc,
  updateFields,
  writeCreate,
  writeUpdate,
} from './firestore-base.service';
import { fromFirestore } from './firestore-mappers';
import { recalcularMembresiasClub } from './membership.service';
import { paths } from './paths';

/**
 * Estructura del club (§8.2): temporadas (activación y copia), categorías, divisiones,
 * sistemas de juego y recursos. Solo el coordinador escribe (reglas §7.2).
 */

type OnError = (error: AppError) => void;

// ---------------------------------------------------------------------------------------
// Temporadas
// ---------------------------------------------------------------------------------------

export function subscribeTemporadas(
  clubId: string,
  onData: (temporadas: Temporada[]) => void,
  onError: OnError,
): Unsubscribe {
  return subscribeEntities<Temporada>(paths.temporadas(clubId), [], onData, onError);
}

export interface TemporadaDatos {
  nombre: string;
  fecha_inicio: Date;
  fecha_fin: Date;
}

/** El ID es el slug («2025-26»): único por club y legible en las rutas. */
export async function crearTemporada(
  clubId: string,
  datos: TemporadaDatos,
  actorUid: string,
): Promise<string> {
  const slug = slugTemporada(datos.nombre);
  return createDoc<Temporada>(
    paths.temporadas(clubId),
    { ...datos, nombre: datos.nombre.trim(), slug, estado: 'abierta', es_activa: false },
    actorUid,
    slug,
  );
}

/** Edita nombre y fechas (el slug, que es el ID, no cambia). */
export async function actualizarTemporada(
  clubId: string,
  temporadaUid: string,
  datos: TemporadaDatos,
  actorUid: string,
): Promise<void> {
  await updateDoc<Temporada>(
    paths.temporada(clubId, temporadaUid),
    { ...datos, nombre: datos.nombre.trim() },
    actorUid,
  );
}

/** Cerrar una temporada la deja en solo lectura (lo imponen también las reglas). */
export async function cerrarTemporada(
  clubId: string,
  temporadaUid: string,
  actorUid: string,
): Promise<void> {
  await updateDoc<Temporada>(
    paths.temporada(clubId, temporadaUid),
    { estado: 'cerrada' },
    actorUid,
  );
}

/**
 * Activa una temporada (§8.2): en una transacción desactiva las demás y apunta el club a la
 * nueva. Después recalcula `miembros` y `persona.equipo_uid` de todo el club con los equipos de
 * la nueva temporada, en lotes idempotentes (ADR-0028).
 */
export async function activarTemporada(
  clubId: string,
  temporadaUid: string,
  actorUid: string,
): Promise<void> {
  const temporadas = await listEntities<Temporada>(paths.temporadas(clubId));
  await withFirebaseErrors(() =>
    runTransaction(getDb(), async (tx) => {
      const frescas = await Promise.all(
        temporadas.map(async (t) => {
          const snap = await tx.get(docRef(paths.temporada(clubId, t.uid)));
          const data = snap.data();
          return snap.exists() && data ? fromFirestore<Temporada>(snap.id, data) : null;
        }),
      );
      const plan = planActivacion(
        frescas.filter((t): t is Temporada => t !== null),
        temporadaUid,
      );
      for (const uid of plan.desactivar) {
        writeUpdate(tx, docRef(paths.temporada(clubId, uid)), { es_activa: false }, actorUid);
      }
      writeUpdate(tx, docRef(paths.temporada(clubId, plan.activar)), { es_activa: true }, actorUid);
      writeUpdate(tx, docRef(paths.club(clubId)), { temporada_activa_uid: temporadaUid }, actorUid);
      const nombre = frescas.find((t) => t?.uid === temporadaUid)?.nombre ?? temporadaUid;
      writeAudit(tx, clubId, actorUid, {
        accion: 'otro',
        entidad: 'temporada',
        entidad_uid: temporadaUid,
        resumen: `Temporada activa: ${nombre}`,
      });
    }),
  );
  await recalcularMembresiasClub(clubId, temporadaUid, actorUid);
}

export interface ResultadoCopia {
  divisiones: number;
  equipos: number;
  omitidos: number;
}

/**
 * Asistente «Copiar estructura a nueva temporada» (§8.2): duplica divisiones y equipos con su
 * staff y sin jugadores. Los IDs son deterministas, así que repetirlo no duplica nada.
 */
export async function copiarEstructura(params: {
  clubId: string;
  origen: Pick<Temporada, 'uid' | 'nombre'>;
  destino: Pick<Temporada, 'uid' | 'nombre'>;
  incluirStaff: boolean;
  esDestinoActiva: boolean;
  actorUid: string;
}): Promise<ResultadoCopia> {
  const { clubId, origen, destino, actorUid } = params;
  const porTemporada = (t: string) => [where('temporada_uid', '==', t)];
  const [divOrigen, eqOrigen, divDestino, eqDestino] = await Promise.all([
    listEntities<Division>(paths.divisiones(clubId), porTemporada(origen.uid)),
    listEntities<Equipo>(paths.equipos(clubId), porTemporada(origen.uid)),
    listEntities<Division>(paths.divisiones(clubId), porTemporada(destino.uid), {
      includeDeleted: true,
    }),
    listEntities<Equipo>(paths.equipos(clubId), porTemporada(destino.uid), {
      includeDeleted: true,
    }),
  ]);
  const plan = planCopiaEstructura({
    origen: { divisiones: divOrigen, equipos: eqOrigen },
    destinoUid: destino.uid,
    existentes: { divisiones: divDestino, equipos: eqDestino },
    incluirStaff: params.incluirStaff,
  });
  if (plan.divisiones.length + plan.equipos.length > 0) {
    await withFirebaseErrors(async () => {
      const batch = writeBatch(getDb());
      for (const d of plan.divisiones) {
        writeCreate(batch, docRef(paths.division(clubId, d.id)), d.data, actorUid);
      }
      for (const e of plan.equipos) {
        writeCreate(batch, docRef(paths.equipo(clubId, e.id)), e.data, actorUid);
      }
      writeAudit(batch, clubId, actorUid, {
        accion: 'otro',
        entidad: 'temporada',
        entidad_uid: destino.uid,
        resumen: `Copia de estructura ${origen.nombre} → ${destino.nombre}: ${plan.equipos.length} equipos, ${plan.divisiones.length} divisiones`,
      });
      await batch.commit();
    });
    if (params.esDestinoActiva && params.incluirStaff) {
      await recalcularMembresiasClub(clubId, destino.uid, actorUid);
    }
  }
  return {
    divisiones: plan.divisiones.length,
    equipos: plan.equipos.length,
    omitidos: plan.omitidos,
  };
}

// ---------------------------------------------------------------------------------------
// Categorías y divisiones
// ---------------------------------------------------------------------------------------

export function subscribeCategorias(
  clubId: string,
  onData: (categorias: Categoria[]) => void,
  onError: OnError,
): Unsubscribe {
  return subscribeEntities<Categoria>(paths.categorias(clubId), [], onData, onError);
}

export async function guardarCategoria(
  clubId: string,
  categoriaUid: string | null,
  datos: NewEntity<Categoria>,
  actorUid: string,
): Promise<string> {
  if (!categoriaUid) return createDoc<Categoria>(paths.categorias(clubId), datos, actorUid);
  await updateDoc<Categoria>(paths.categoria(clubId, categoriaUid), datos, actorUid);
  return categoriaUid;
}

/** Una categoría con equipos vigentes (de cualquier temporada) no se puede borrar. */
export async function eliminarCategoria(
  clubId: string,
  categoriaUid: string,
  actorUid: string,
): Promise<void> {
  const enUso = await listEntities<Equipo>(paths.equipos(clubId), [
    where('categoria_uid', '==', categoriaUid),
  ]);
  if (enUso.length > 0) throw new AppError('conflict', 'coordinador.categorias.errors.enUso');
  await softDelete(paths.categoria(clubId, categoriaUid), actorUid);
}

export function subscribeDivisiones(
  clubId: string,
  temporadaUid: string,
  onData: (divisiones: Division[]) => void,
  onError: OnError,
): Unsubscribe {
  return subscribeEntities<Division>(
    paths.divisiones(clubId),
    [where('temporada_uid', '==', temporadaUid)],
    onData,
    onError,
  );
}

export async function guardarDivision(
  clubId: string,
  divisionUid: string | null,
  datos: NewEntity<Division>,
  actorUid: string,
): Promise<string> {
  if (!divisionUid) return createDoc<Division>(paths.divisiones(clubId), datos, actorUid);
  await updateDoc<Division>(paths.division(clubId, divisionUid), datos, actorUid);
  return divisionUid;
}

export async function eliminarDivision(
  clubId: string,
  divisionUid: string,
  actorUid: string,
): Promise<void> {
  await softDelete(paths.division(clubId, divisionUid), actorUid);
}

// ---------------------------------------------------------------------------------------
// Sistemas de juego (RF-015)
// ---------------------------------------------------------------------------------------

export function subscribeSistemas(
  clubId: string,
  onData: (sistemas: SistemaJuego[]) => void,
  onError: OnError,
): Unsubscribe {
  return subscribeEntities<SistemaJuego>(paths.sistemasJuego(clubId), [], onData, onError);
}

export async function guardarSistema(
  clubId: string,
  sistemaUid: string | null,
  datos: NewEntity<SistemaJuego>,
  actorUid: string,
): Promise<string> {
  if (!sistemaUid) return createDoc<SistemaJuego>(paths.sistemasJuego(clubId), datos, actorUid);
  await updateDoc<SistemaJuego>(paths.sistemaJuego(clubId, sistemaUid), datos, actorUid);
  return sistemaUid;
}

export async function eliminarSistema(
  clubId: string,
  sistemaUid: string,
  actorUid: string,
): Promise<void> {
  await softDelete(paths.sistemaJuego(clubId, sistemaUid), actorUid);
}

/**
 * Crea las formaciones predefinidas que falten (§6). Las borradas no se recrean: el ID
 * determinista ya existe y las reglas no permiten sobrescribirlo como alta.
 */
export async function sembrarSistemasPredefinidos(
  clubId: string,
  actorUid: string,
): Promise<number> {
  const existentes = await listEntities<SistemaJuego>(paths.sistemasJuego(clubId), [], {
    includeDeleted: true,
  });
  const pendientes = semillasPendientes(existentes);
  if (pendientes.length === 0) return 0;
  await withFirebaseErrors(async () => {
    const batch = writeBatch(getDb());
    for (const s of pendientes) {
      writeCreate(batch, docRef(paths.sistemaJuego(clubId, s.id)), s.data, actorUid);
    }
    await batch.commit();
  });
  return pendientes.length;
}

// ---------------------------------------------------------------------------------------
// Recursos (RF-008)
// ---------------------------------------------------------------------------------------

export function subscribeRecursos(
  clubId: string,
  onData: (recursos: Recurso[]) => void,
  onError: OnError,
): Unsubscribe {
  return subscribeEntities<Recurso>(paths.recursos(clubId), [], onData, onError);
}

export async function guardarRecurso(
  clubId: string,
  recursoUid: string | null,
  datos: NewEntity<Recurso>,
  actorUid: string,
): Promise<string> {
  if (!recursoUid) return createDoc<Recurso>(paths.recursos(clubId), datos, actorUid);
  await updateFields(
    paths.recurso(clubId, recursoUid),
    conNulos(datos, ['ubicacion', 'notas']),
    actorUid,
  );
  return recursoUid;
}

export async function eliminarRecurso(
  clubId: string,
  recursoUid: string,
  actorUid: string,
): Promise<void> {
  await softDelete(paths.recurso(clubId, recursoUid), actorUid);
}
