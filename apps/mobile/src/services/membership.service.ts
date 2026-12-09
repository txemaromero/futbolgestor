import { where, writeBatch, type DocumentData, type DocumentReference } from 'firebase/firestore';

import {
  computeMembership,
  membershipChanged,
  type EquipoMembership,
  type MembershipFields,
} from '../domain/membership';
import { getDb } from '../firebase';
import type { Equipo, Miembro, Persona } from '../models';
import { withFirebaseErrors } from './errors';
import {
  docRef,
  listEntities,
  writeCreate,
  writeUpdate,
  type DocWriter,
} from './firestore-base.service';
import { paths } from './paths';

export interface RecomputeMembershipParams {
  clubId: string;
  persona: Pick<Persona, 'uid' | 'user_uid' | 'roles' | 'estado' | 'bloqueado' | 'tutelados_uids'>;
  /** Equipos de la temporada activa (con los cambios que se van a guardar ya aplicados). */
  equiposTemporadaActiva: readonly EquipoMembership[];
  /** Miembro actual (`null` si todavía no existe, p. ej. al aprobar una solicitud). */
  miembroActual: Pick<Miembro, keyof MembershipFields> | null;
  actorUid: string;
}

export type RecomputeResult =
  | { status: 'sin-cuenta' }
  | { status: 'sin-cambios'; fields: MembershipFields }
  | { status: 'creado' | 'actualizado'; fields: MembershipFields };

/**
 * Recalcula `clubs/{c}/miembros/{user_uid}` dentro del mismo batch o transacción que
 * cambia roles, equipos o vínculos familiares (§7.1 paso 4). Así la autorización nunca
 * queda desfasada respecto a los datos.
 *
 * Si la persona no tiene cuenta vinculada (`user_uid == null`) no hay miembro que actualizar.
 */
export function recomputeMembership(
  writer: DocWriter,
  params: RecomputeMembershipParams,
): RecomputeResult {
  const { clubId, persona, equiposTemporadaActiva, miembroActual, actorUid } = params;
  if (!persona.user_uid) return { status: 'sin-cuenta' };

  const fields = computeMembership({
    persona,
    equipos: equiposTemporadaActiva,
    estadoActual: miembroActual?.estado ?? null,
  });

  const ref = docRef(paths.miembro(clubId, persona.user_uid));
  if (!miembroActual) {
    writeCreate(writer, ref, fields, actorUid);
    return { status: 'creado', fields };
  }
  if (!membershipChanged(miembroActual, fields)) {
    return { status: 'sin-cambios', fields };
  }
  writeUpdate(writer, ref, fields, actorUid);
  return { status: 'actualizado', fields };
}

/** Escrituras de un batch como máximo (límite de Firestore: 500). */
export const MAX_ESCRITURAS_LOTE = 450;

type Operacion = ['set' | 'update', DocumentReference, DocumentData];

/**
 * Recalcula `miembros` y `persona.equipo_uid` de todo el club con los equipos de una temporada
 * (tras activarla o copiar staff en ella, ADR-0028). Las escrituras son deterministas, así que
 * si un lote falla se puede repetir sin efectos secundarios. Solo actualiza miembros que ya
 * existen: nunca concede acceso a quien no lo tenía. Devuelve el número de escrituras.
 */
export async function recalcularMembresiasClub(
  clubId: string,
  temporadaUid: string,
  actorUid: string,
): Promise<number> {
  const [personas, miembros, equipos] = await Promise.all([
    listEntities<Persona>(paths.personas(clubId)),
    listEntities<Miembro>(paths.miembros(clubId)),
    listEntities<Equipo>(paths.equipos(clubId), [where('temporada_uid', '==', temporadaUid)]),
  ]);
  const miembroDe = new Map(miembros.map((m) => [m.uid, m]));
  const equipoDe = new Map<string, string>();
  for (const e of equipos) {
    if (!e.es_activo || e.eliminado_en) continue;
    for (const j of e.jugadores_uids) equipoDe.set(j, e.uid);
  }

  const operaciones: Operacion[] = [];
  const recolector: DocWriter = {
    set: (ref, data) => operaciones.push(['set', ref, data]),
    update: (ref, data) => operaciones.push(['update', ref, data]),
  };
  for (const persona of personas) {
    const equipo = equipoDe.get(persona.uid) ?? null;
    if ((persona.equipo_uid ?? null) !== equipo) {
      writeUpdate(
        recolector,
        docRef(paths.persona(clubId, persona.uid)),
        { equipo_uid: equipo },
        actorUid,
      );
    }
    const miembro = persona.user_uid ? miembroDe.get(persona.user_uid) : undefined;
    if (miembro) {
      recomputeMembership(recolector, {
        clubId,
        persona,
        equiposTemporadaActiva: equipos,
        miembroActual: miembro,
        actorUid,
      });
    }
  }

  for (let i = 0; i < operaciones.length; i += MAX_ESCRITURAS_LOTE) {
    const lote = operaciones.slice(i, i + MAX_ESCRITURAS_LOTE);
    await withFirebaseErrors(async () => {
      const batch = writeBatch(getDb());
      for (const [tipo, ref, data] of lote) {
        if (tipo === 'set') batch.set(ref, data);
        else batch.update(ref, data);
      }
      await batch.commit();
    });
  }
  return operaciones.length;
}
