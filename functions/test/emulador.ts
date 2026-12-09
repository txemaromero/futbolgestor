import { randomUUID } from 'node:crypto';

import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';

import type { MensajePush, ReciboPush, ServicioPush, TicketPush } from '../src/notifications/push';
import type { Contexto } from '../src/triggers/convocatorias';

/**
 * Utilidades de los tests con el emulador de Firestore (`npm run test:functions` desde la raíz
 * lo arranca con `firebase emulators:exec`). Sin emulador, esos tests se saltan.
 *
 * Cada test monta su propio club con IDs únicos: los ficheros corren en paralelo sobre la misma
 * base de datos.
 */

export const hayEmulador = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
/** El emulador de Storage (limpieza de huérfanos) también lo arranca `npm run test:functions`. */
export const hayStorage = hayEmulador && Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST);

export function baseDatos(): Firestore {
  const app = initializeApp({ projectId: 'demo-futbolgestor' }, `test-${randomUUID()}`);
  return getFirestore(app);
}

export const ts = (iso: string) => Timestamp.fromDate(new Date(iso));

export interface PushFalso extends ServicioPush {
  enviados: MensajePush[];
  /** Ticket de cada mensaje (por defecto, `ok` con un ID nuevo). */
  ticket: (m: MensajePush) => TicketPush;
  recibosListos: Record<string, ReciboPush>;
}

export function pushFalso(): PushFalso {
  const falso: PushFalso = {
    enviados: [],
    ticket: () => ({ status: 'ok', id: `ticket-${randomUUID()}` }),
    recibosListos: {},
    esToken: (t) => /^ExponentPushToken\[.+\]$/.test(t),
    async enviar(mensajes) {
      falso.enviados.push(...mensajes);
      return mensajes.map((m) => falso.ticket(m));
    },
    async recibos(ids) {
      return Object.fromEntries(
        ids.flatMap((id) => (falso.recibosListos[id] ? [[id, falso.recibosListos[id]]] : [])),
      );
    },
  };
  return falso;
}

export const token = (uid: string) => `ExponentPushToken[${uid}]`;

/**
 * Club de prueba:
 * - equipo `eq-1` (temporada activa) con Ana y Ben; Ana tiene cuenta, Ben no;
 * - la madre (en inglés) tutela a los dos; un familiar bloqueado tutela a Ben;
 * - entrenador, ayudante y coordinador; todos con un dispositivo.
 */
export async function montarClub(db: Firestore) {
  const s = randomUUID().slice(0, 8);
  const club = `club-${s}`;
  const u = {
    ana: `ana-${s}`,
    madre: `madre-${s}`,
    ent: `ent-${s}`,
    ayu: `ayu-${s}`,
    coord: `coord-${s}`,
    bloq: `bloq-${s}`,
  };
  const batch = db.batch();
  const set = (ruta: string, datos: Record<string, unknown>) => batch.set(db.doc(ruta), datos);
  set(`clubs/${club}`, { nombre: 'Club Test', temporada_activa_uid: '2026-2027' });
  set(`clubs/${club}/equipos/eq-1`, {
    nombre: 'Alevín A',
    temporada_uid: '2026-2027',
    jugadores_uids: ['p-ana', 'p-ben'],
  });
  set(`clubs/${club}/personas/p-ana`, { nombre: 'Ana', apellidos: 'Pérez' });
  set(`clubs/${club}/personas/p-ben`, { nombre: 'Ben', apellidos: 'Ruiz' });
  const miembro = (uid: string, datos: Record<string, unknown>) =>
    set(`clubs/${club}/miembros/${uid}`, {
      estado: 'activo',
      roles: [],
      equipos_entrenador: [],
      equipos_ayudante: [],
      equipos_jugador: [],
      jugadores_tutelados: [],
      equipos_familiar: [],
      ...datos,
    });
  miembro(u.ana, { persona_uid: 'p-ana', roles: ['jugador'], equipos_jugador: ['eq-1'] });
  miembro(u.madre, {
    persona_uid: 'p-madre',
    roles: ['familiar'],
    jugadores_tutelados: ['p-ana', 'p-ben'],
  });
  miembro(u.ent, { persona_uid: 'p-ent', roles: ['entrenador'], equipos_entrenador: ['eq-1'] });
  miembro(u.ayu, { persona_uid: 'p-ayu', roles: ['ayudante'], equipos_ayudante: ['eq-1'] });
  miembro(u.coord, { persona_uid: 'p-coord', roles: ['coordinador'] });
  miembro(u.bloq, {
    persona_uid: 'p-bloq',
    roles: ['familiar'],
    estado: 'bloqueado',
    jugadores_tutelados: ['p-ben'],
  });
  for (const uid of Object.values(u)) {
    set(`users/${uid}`, { email: `${uid}@test.com`, idioma: uid === u.madre ? 'en' : 'es' });
    set(`users/${uid}/dispositivos/d1`, {
      expo_push_token: token(uid),
      plataforma: 'android',
    });
  }
  await batch.commit();
  return { club, u, s };
}

export type Club = Awaited<ReturnType<typeof montarClub>>;

export async function bandeja(db: Firestore, uid: string) {
  const snap = await db.collection(`users/${uid}/notificaciones`).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Record<string, unknown>);
}

export const contexto = (db: Firestore, push: PushFalso): Contexto => ({ db, push });

/** Mensajes enviados a un usuario (por su token). */
export const pushesDe = (push: PushFalso, uid: string) =>
  push.enviados.filter((m) => m.to === token(uid));
