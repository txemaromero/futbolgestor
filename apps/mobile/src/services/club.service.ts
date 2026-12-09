import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';

import { generarCodigoInvitacion } from '../domain/ids';
import { AppError } from '../domain/errors';
import { getDb } from '../firebase';
import {
  CONFIGURACION_CLUB_POR_DEFECTO,
  type Club,
  type CodigoInvitacion,
  type Miembro,
  type Solicitud,
  type Temporada,
} from '../models';
import { suscribirConCache } from './cache.service';
import { withFirebaseErrors } from './errors';
import {
  activeQuery,
  auditOnCreate,
  getEntity,
  subscribeEntity,
  writeCreate,
} from './firestore-base.service';
import { paths } from './paths';

/**
 * Alta y vinculación a clubes (§7.1) y suscripciones del club activo.
 */

export interface CreateClubParams {
  uid: string;
  email: string;
  clubNombre: string;
  clubNombreCorto: string;
  nombre: string;
  apellidos: string;
}

const MAX_CODE_ATTEMPTS = 5;

/** Código de invitación libre (no usado por ningún club). */
export async function freeInvitationCode(random: () => number): Promise<string> {
  for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) {
    const codigo = generarCodigoInvitacion(random);
    const snap = await getDoc(doc(getDb(), paths.codigoInvitacion(codigo)));
    if (!snap.exists()) return codigo;
  }
  throw new AppError('conflict', 'errors.conflict');
}

/**
 * Crea el club en un único batch (§7.1 paso 2): club, código de invitación, ficha de la
 * persona, miembro coordinador, auditoría y perfil del usuario. Las reglas solo aceptan este
 * batch completo (`isClubBootstrap`).
 */
export async function createClub(
  params: CreateClubParams,
  random: () => number = Math.random,
): Promise<string> {
  const { uid, email } = params;
  return withFirebaseErrors(async () => {
    const db = getDb();
    const codigo = await freeInvitationCode(random);
    const clubRef = doc(collection(db, 'clubs'));
    const clubId = clubRef.id;
    const personaRef = doc(collection(db, paths.personas(clubId)));
    const nombre = params.nombre.trim();
    const apellidos = params.apellidos.trim();
    const clubNombre = params.clubNombre.trim();

    const batch = writeBatch(db);
    writeCreate(
      batch,
      clubRef,
      {
        nombre: clubNombre,
        nombre_corto: params.clubNombreCorto.trim(),
        codigo_invitacion: codigo,
        configuracion: { ...CONFIGURACION_CLUB_POR_DEFECTO },
      },
      uid,
    );
    batch.set(doc(db, paths.codigoInvitacion(codigo)), {
      club_uid: clubId,
      club_nombre: clubNombre,
      creado_por: uid,
      creado_en: serverTimestamp(),
    });
    writeCreate(
      batch,
      personaRef,
      {
        user_uid: uid,
        email,
        nombre,
        apellidos,
        roles: ['coordinador'],
        estado: 'activo',
        bloqueado: false,
        familiares_uids: [],
        tutelados_uids: [],
      },
      uid,
    );
    writeCreate(
      batch,
      doc(db, paths.miembro(clubId, uid)),
      {
        persona_uid: personaRef.id,
        roles: ['coordinador'],
        estado: 'activo',
        equipos_entrenador: [],
        equipos_ayudante: [],
        equipos_jugador: [],
        jugadores_tutelados: [],
        equipos_familiar: [],
      },
      uid,
    );
    batch.set(doc(collection(db, paths.auditoria(clubId))), {
      actor_uid: uid,
      accion: 'alta_club',
      entidad: 'club',
      entidad_uid: clubId,
      timestamp: serverTimestamp(),
    });
    batch.update(doc(db, paths.user(uid)), {
      nombre,
      apellidos,
      club_ids: arrayUnion(clubId),
      club_activo_uid: clubId,
      rol_activo: 'coordinador',
      actualizado_en: serverTimestamp(),
    });
    await batch.commit();
    return clubId;
  });
}

export interface ClubLookup {
  clubId: string;
  clubNombre: string;
}

export async function findClubByInvitationCode(codigo: string): Promise<ClubLookup | null> {
  return withFirebaseErrors(async () => {
    const snap = await getDoc(doc(getDb(), paths.codigoInvitacion(codigo)));
    const data = snap.data() as Pick<CodigoInvitacion, 'club_uid' | 'club_nombre'> | undefined;
    return snap.exists() && data ? { clubId: data.club_uid, clubNombre: data.club_nombre } : null;
  });
}

export interface JoinClubParams {
  clubId: string;
  uid: string;
  email: string;
  nombre: string;
  apellidos: string;
}

/** Solicita unirse (§7.1 paso 3): crea la solicitud y activa ese club en el perfil. */
export async function requestToJoinClub(params: JoinClubParams): Promise<void> {
  await withFirebaseErrors(async () => {
    const db = getDb();
    const nombre = params.nombre.trim();
    const apellidos = params.apellidos.trim();
    const batch = writeBatch(db);
    batch.set(doc(db, paths.solicitud(params.clubId, params.uid)), {
      email: params.email,
      nombre: `${nombre} ${apellidos}`.trim(),
      estado: 'pendiente',
      ...auditOnCreate(params.uid),
    });
    batch.update(doc(db, paths.user(params.uid)), {
      nombre,
      apellidos,
      club_ids: arrayUnion(params.clubId),
      club_activo_uid: params.clubId,
      actualizado_en: serverTimestamp(),
    });
    await batch.commit();
  });
}

/**
 * Abandona una solicitud: la borra si sigue pendiente y quita el club del perfil, para
 * poder probar con otro código.
 */
export async function leaveJoinRequest(
  clubId: string,
  uid: string,
  pendiente: boolean,
): Promise<void> {
  await withFirebaseErrors(async () => {
    if (pendiente) await deleteDoc(doc(getDb(), paths.solicitud(clubId, uid)));
    await updateDoc(doc(getDb(), paths.user(uid)), {
      club_ids: arrayRemove(clubId),
      club_activo_uid: null,
      actualizado_en: serverTimestamp(),
    });
  });
}

export function subscribeClub(
  clubId: string,
  onData: (club: Club | null) => void,
  onError: Parameters<typeof subscribeEntity>[2],
): Unsubscribe {
  return suscribirConCache<Club | null>(
    `club:${clubId}`,
    (entregar, fallar) => subscribeEntity<Club>(paths.club(clubId), entregar, fallar),
    onData,
    onError,
  );
}

export function subscribeMiembro(
  clubId: string,
  uid: string,
  onData: (miembro: Miembro | null) => void,
  onError: Parameters<typeof subscribeEntity>[2],
): Unsubscribe {
  return suscribirConCache<Miembro | null>(
    `miembro:${clubId}:${uid}`,
    (entregar, fallar) => subscribeEntity<Miembro>(paths.miembro(clubId, uid), entregar, fallar),
    onData,
    onError,
  );
}

export function subscribeSolicitud(
  clubId: string,
  uid: string,
  onData: (solicitud: Solicitud | null) => void,
  onError: Parameters<typeof subscribeEntity>[2],
): Unsubscribe {
  return suscribirConCache<Solicitud | null>(
    `solicitud:${clubId}:${uid}`,
    (entregar, fallar) =>
      subscribeEntity<Solicitud>(paths.solicitud(clubId, uid), entregar, fallar),
    onData,
    onError,
  );
}

export function subscribeTemporada(
  clubId: string,
  temporadaId: string,
  onData: (temporada: Temporada | null) => void,
  onError: Parameters<typeof subscribeEntity>[2],
): Unsubscribe {
  return suscribirConCache<Temporada | null>(
    `temporada:${clubId}:${temporadaId}`,
    (entregar, fallar) =>
      subscribeEntity<Temporada>(`${paths.temporadas(clubId)}/${temporadaId}`, entregar, fallar),
    onData,
    onError,
  );
}

/** Nombre de un club para el selector de club (`null` si el usuario aún no puede leerlo). */
export async function getClubName(clubId: string): Promise<string | null> {
  try {
    const club = await getEntity<Club>(paths.club(clubId));
    return club?.nombre ?? null;
  } catch {
    return null;
  }
}

/** Coordinadores activos del club (lo usa «Eliminar cuenta» para no dejar el club huérfano). */
export async function countActiveCoordinators(clubId: string): Promise<number> {
  return withFirebaseErrors(async () => {
    const snap = await getDocs(
      activeQuery(paths.miembros(clubId), [
        where('roles', 'array-contains', 'coordinador'),
        where('estado', '==', 'activo'),
      ]),
    );
    return snap.size;
  });
}
