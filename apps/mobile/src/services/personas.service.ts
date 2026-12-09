import { collection, doc, where, writeBatch, type Unsubscribe } from 'firebase/firestore';

import { nombreCompleto, planVinculoFamiliar } from '../domain/coordinador/personas';
import type { EquipoMembership } from '../domain/membership';
import { ROLES_LISTABLES_SIN_STAFF } from '../domain/roles';
import type { AppError } from '../domain/errors';
import { getDb } from '../firebase';
import type { DatosPrivados, GeneroPersona, Miembro, NewEntity, Persona } from '../models';
import { suscribirConCache } from './cache.service';
import { writeAudit } from './auditoria.service';
import { withFirebaseErrors } from './errors';
import {
  conNulos,
  docRef,
  getEntity,
  subscribeEntities,
  updateDoc,
  writeCreate,
  writeUpdate,
  updateFields,
} from './firestore-base.service';
import { recomputeMembership } from './membership.service';
import { paths } from './paths';
import { uploadPersonaAvatar } from './storage.service';

/**
 * Personas del club (§8.2): ficha básica + `privado/datos`, roles, bloqueo, foto y vínculos
 * familiar ↔ jugador. Los cambios que afectan a la autorización recalculan `miembros` en el
 * mismo batch (§7.1 paso 4).
 */

export type DatosBasicos = Pick<
  Persona,
  | 'nombre'
  | 'apellidos'
  | 'email'
  | 'roles'
  | 'estado'
  | 'numero_camiseta'
  | 'posicion_habitual'
  | 'pie_dominante'
>;

const OPCIONALES_PERSONA = [
  'email',
  'numero_camiseta',
  'posicion_habitual',
  'pie_dominante',
] as const;
const OPCIONALES_PRIVADO = [
  'telefono',
  'direccion',
  'contacto_emergencia',
  'alergias_y_observaciones',
  'consentimiento',
  'genero',
] as const;

export function subscribePersonas(
  clubId: string,
  onData: (personas: Persona[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return suscribirConCache<Persona[]>(
    `personas:${clubId}`,
    (entregar, fallar) => subscribeEntities<Persona>(paths.personas(clubId), [], entregar, fallar),
    onData,
    onError,
  );
}

/**
 * Las personas que pueden listar el jugador y el familiar (ADR-0094): el staff y los jugadores.
 * Las reglas no dejan a estos roles listar la colección entera (RF-021: nunca a otras familias).
 */
export function subscribePersonasVisibles(
  clubId: string,
  onData: (personas: Persona[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return suscribirConCache<Persona[]>(
    `personas-visibles:${clubId}`,
    (entregar, fallar) =>
      subscribeEntities<Persona>(
        paths.personas(clubId),
        [where('roles', 'array-contains-any', [...ROLES_LISTABLES_SIN_STAFF])],
        entregar,
        fallar,
      ),
    onData,
    onError,
  );
}

export async function getDatosPrivados(
  clubId: string,
  personaUid: string,
): Promise<DatosPrivados | null> {
  return getEntity<DatosPrivados>(paths.privado(clubId, personaUid));
}

export interface DatosAsignacion {
  fecha_nacimiento: Date | null;
  genero: GeneroPersona | null;
}

/**
 * Fecha de nacimiento y género de cada jugador (para la categoría y los avisos de CU-06,
 * BL-08). Los ilegibles quedan en `null`.
 */
export async function datosParaAsignar(
  clubId: string,
  personaUids: readonly string[],
): Promise<Record<string, DatosAsignacion>> {
  const entradas = await Promise.all(
    personaUids.map(async (uid) => {
      try {
        const privado = await getDatosPrivados(clubId, uid);
        return [
          uid,
          { fecha_nacimiento: privado?.fecha_nacimiento ?? null, genero: privado?.genero ?? null },
        ] as const;
      } catch {
        return [uid, { fecha_nacimiento: null, genero: null }] as const;
      }
    }),
  );
  return Object.fromEntries(entradas);
}

/** Alta de una persona sin cuenta (la cuenta se vincula al aprobar su solicitud). */
export async function crearPersona(params: {
  clubId: string;
  actorUid: string;
  basicos: DatosBasicos;
  privado: NewEntity<DatosPrivados> | null;
}): Promise<string> {
  const { clubId, actorUid } = params;
  return withFirebaseErrors(async () => {
    const db = getDb();
    const ref = doc(collection(db, paths.personas(clubId)));
    const batch = writeBatch(db);
    writeCreate(
      batch,
      ref,
      {
        ...params.basicos,
        user_uid: null,
        bloqueado: false,
        familiares_uids: [],
        tutelados_uids: [],
      },
      actorUid,
    );
    if (params.privado) {
      writeCreate(batch, docRef(paths.privado(clubId, ref.id)), params.privado, actorUid);
    }
    await batch.commit();
    return ref.id;
  });
}

async function miembroDe(clubId: string, persona: Pick<Persona, 'user_uid'>) {
  return persona.user_uid ? getEntity<Miembro>(paths.miembro(clubId, persona.user_uid)) : null;
}

/**
 * Edita la ficha (y los datos privados). Si cambian los roles o el estado y la persona tiene
 * cuenta, recalcula su miembro en el mismo batch y audita el cambio de roles.
 */
export async function actualizarPersona(params: {
  clubId: string;
  actorUid: string;
  persona: Persona;
  basicos: DatosBasicos;
  privado: NewEntity<DatosPrivados> | null;
  privadoExiste: boolean;
  equiposActivos: readonly EquipoMembership[];
}): Promise<void> {
  const { clubId, actorUid, persona, basicos } = params;
  const miembro = await miembroDe(clubId, persona);
  await withFirebaseErrors(async () => {
    const batch = writeBatch(getDb());
    writeUpdate(
      batch,
      docRef(paths.persona(clubId, persona.uid)),
      conNulos(basicos, OPCIONALES_PERSONA),
      actorUid,
    );
    if (params.privado) {
      const ref = docRef(paths.privado(clubId, persona.uid));
      if (params.privadoExiste) {
        writeUpdate(batch, ref, conNulos(params.privado, OPCIONALES_PRIVADO), actorUid);
      } else {
        writeCreate(batch, ref, params.privado, actorUid);
      }
    }
    if (miembro) {
      recomputeMembership(batch, {
        clubId,
        persona: { ...persona, ...basicos },
        equiposTemporadaActiva: params.equiposActivos,
        miembroActual: miembro,
        actorUid,
      });
    }
    const rolesAntes = [...persona.roles].sort().join(',');
    const rolesDespues = [...basicos.roles].sort().join(',');
    if (rolesAntes !== rolesDespues) {
      writeAudit(batch, clubId, actorUid, {
        accion: 'cambio_roles',
        entidad: 'persona',
        entidad_uid: persona.uid,
        resumen: `${nombreCompleto(basicos)}: ${rolesAntes} → ${rolesDespues}`,
      });
    }
    await batch.commit();
  });
}

/** Bloquear o desbloquear (§8.2): el miembro pasa a `bloqueado` y deja de leer el club. */
export async function bloquearPersona(params: {
  clubId: string;
  actorUid: string;
  persona: Persona;
  bloqueado: boolean;
  equiposActivos: readonly EquipoMembership[];
}): Promise<void> {
  const { clubId, actorUid, persona, bloqueado } = params;
  const miembro = await miembroDe(clubId, persona);
  await withFirebaseErrors(async () => {
    const batch = writeBatch(getDb());
    writeUpdate(batch, docRef(paths.persona(clubId, persona.uid)), { bloqueado }, actorUid);
    if (miembro) {
      recomputeMembership(batch, {
        clubId,
        persona: { ...persona, bloqueado },
        equiposTemporadaActiva: params.equiposActivos,
        miembroActual: miembro,
        actorUid,
      });
    }
    writeAudit(batch, clubId, actorUid, {
      accion: 'bloqueo_persona',
      entidad: 'persona',
      entidad_uid: persona.uid,
      resumen: `${nombreCompleto(persona)} ${bloqueado ? '🔒' : '🔓'}`,
    });
    await batch.commit();
  });
}

/**
 * Vincula o desvincula familiar ↔ jugador en ambos sentidos y recalcula el miembro del
 * familiar (sus tutelados y los equipos de estos) en el mismo batch.
 */
export async function vincularFamiliar(params: {
  clubId: string;
  actorUid: string;
  familiar: Persona;
  jugador: Persona;
  vincular: boolean;
  equiposActivos: readonly EquipoMembership[];
}): Promise<void> {
  const { clubId, actorUid, familiar, jugador } = params;
  const plan = planVinculoFamiliar(familiar, jugador, params.vincular);
  const miembro = await miembroDe(clubId, familiar);
  await withFirebaseErrors(async () => {
    const batch = writeBatch(getDb());
    writeUpdate(batch, docRef(paths.persona(clubId, familiar.uid)), plan.familiar, actorUid);
    writeUpdate(batch, docRef(paths.persona(clubId, jugador.uid)), plan.jugador, actorUid);
    if (miembro) {
      recomputeMembership(batch, {
        clubId,
        persona: { ...familiar, ...plan.familiar },
        equiposTemporadaActiva: params.equiposActivos,
        miembroActual: miembro,
        actorUid,
      });
    }
    writeAudit(batch, clubId, actorUid, {
      accion: 'vinculo_familiar',
      entidad: 'persona',
      entidad_uid: jugador.uid,
      resumen: `${params.vincular ? '+' : '−'} ${nombreCompleto(familiar)} ↔ ${nombreCompleto(jugador)}`,
    });
    await batch.commit();
  });
}

/** Foto de la persona: se sube comprimida y se guarda su URL en la ficha. */
export async function actualizarFotoPersona(params: {
  clubId: string;
  actorUid: string;
  personaUid: string;
  localUri: string;
}): Promise<string> {
  const url = await uploadPersonaAvatar(params.clubId, params.personaUid, params.localUri);
  await updateDoc<Persona>(
    paths.persona(params.clubId, params.personaUid),
    { foto_url: url },
    params.actorUid,
  );
  return url;
}

/** Preferencia de la jugadora: registrar la fase del ciclo en el bienestar (§8.6). */
export async function actualizarPreferenciaCiclo(
  clubId: string,
  actorUid: string,
  personaUid: string,
  valor: boolean,
): Promise<void> {
  await updateFields(
    paths.privado(clubId, personaUid),
    { registrar_fase_menstrual: valor },
    actorUid,
  );
}
