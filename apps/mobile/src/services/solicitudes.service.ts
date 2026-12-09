import { collection, doc, where, writeBatch, type Unsubscribe } from 'firebase/firestore';

import { nombreCompleto } from '../domain/coordinador/personas';
import type { AppError } from '../domain/errors';
import type { EquipoMembership } from '../domain/membership';
import { getDb } from '../firebase';
import type { Persona, Rol, Solicitud } from '../models';
import { writeAudit } from './auditoria.service';
import { withFirebaseErrors } from './errors';
import { docRef, subscribeEntities, writeCreate, writeUpdate } from './firestore-base.service';
import { recomputeMembership } from './membership.service';
import { paths } from './paths';

/**
 * Solicitudes de acceso (§7.1 paso 3, §8.2): el coordinador aprueba (asociando una persona
 * existente o creando una nueva) o rechaza. Al aprobar, en un batch: `persona.user_uid`, el
 * miembro con los roles y equipos calculados, la solicitud y la auditoría.
 */
export function subscribeSolicitudesPendientes(
  clubId: string,
  onData: (solicitudes: Solicitud[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntities<Solicitud>(
    paths.solicitudes(clubId),
    [where('estado', '==', 'pendiente')],
    onData,
    onError,
  );
}

export type Aprobacion =
  /** Vincular la cuenta a una persona existente sin cuenta. */
  | { tipo: 'existente'; persona: Persona }
  /** Crear la ficha de la persona con estos datos y roles. */
  | { tipo: 'nueva'; nombre: string; apellidos: string; roles: Rol[] };

export async function aprobarSolicitud(params: {
  clubId: string;
  actorUid: string;
  solicitud: Solicitud;
  aprobacion: Aprobacion;
  equiposActivos: readonly EquipoMembership[];
}): Promise<string> {
  const { clubId, actorUid, solicitud, aprobacion } = params;
  const authUid = solicitud.uid;
  return withFirebaseErrors(async () => {
    const db = getDb();
    const batch = writeBatch(db);
    let persona: Persona;
    if (aprobacion.tipo === 'existente') {
      persona = { ...aprobacion.persona, user_uid: authUid };
      writeUpdate(
        batch,
        docRef(paths.persona(clubId, persona.uid)),
        { user_uid: authUid, email: persona.email ?? solicitud.email },
        actorUid,
      );
    } else {
      const ref = doc(collection(db, paths.personas(clubId)));
      const datos = {
        user_uid: authUid,
        email: solicitud.email,
        nombre: aprobacion.nombre.trim(),
        apellidos: aprobacion.apellidos.trim(),
        roles: aprobacion.roles,
        estado: 'activo' as const,
        bloqueado: false,
        familiares_uids: [],
        tutelados_uids: [],
      };
      writeCreate(batch, ref, datos, actorUid);
      persona = {
        ...datos,
        uid: ref.id,
        creado_en: null,
        creado_por: actorUid,
        actualizado_en: null,
        actualizado_por: actorUid,
        eliminado_en: null,
        eliminado_por: null,
      };
    }
    recomputeMembership(batch, {
      clubId,
      persona,
      equiposTemporadaActiva: params.equiposActivos,
      miembroActual: null,
      actorUid,
    });
    writeUpdate(
      batch,
      docRef(paths.solicitud(clubId, authUid)),
      { estado: 'aprobada', persona_sugerida_uid: persona.uid },
      actorUid,
    );
    writeAudit(batch, clubId, actorUid, {
      accion: 'aprobacion_solicitud',
      entidad: 'solicitud',
      entidad_uid: authUid,
      resumen: `${solicitud.email} → ${nombreCompleto(persona)}`,
    });
    await batch.commit();
    return persona.uid;
  });
}

export async function rechazarSolicitud(params: {
  clubId: string;
  actorUid: string;
  solicitud: Solicitud;
}): Promise<void> {
  const { clubId, actorUid, solicitud } = params;
  await withFirebaseErrors(async () => {
    const batch = writeBatch(getDb());
    writeUpdate(
      batch,
      docRef(paths.solicitud(clubId, solicitud.uid)),
      { estado: 'rechazada' },
      actorUid,
    );
    writeAudit(batch, clubId, actorUid, {
      accion: 'rechazo_solicitud',
      entidad: 'solicitud',
      entidad_uid: solicitud.uid,
      resumen: solicitud.email,
    });
    await batch.commit();
  });
}
