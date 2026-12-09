import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { C, clubData, miembroData, P, path, personaData, seedScenario, U } from './fixtures';
import { auditCreate, auditSoftDelete, createRulesTestEnv, dbAs, seedDoc } from './helpers';

/**
 * Fase 2: las escrituras exactas que hace la app (club.service, user.service,
 * account.service) pasan las reglas.
 */
let env: RulesTestEnvironment;

const perfilNuevo = (uid: string) => ({
  email: `${uid}@test.local`,
  nombre: '',
  apellidos: '',
  idioma: null,
  tema: 'system',
  club_ids: [],
  perfil_completo: false,
  email_verificado: true,
  biometria_activada: false,
  preferencias_notificacion: {
    convocatorias: true,
    cambios_evento: true,
    respuestas: true,
    salud: true,
    recordatorios: true,
  },
  creado_en: serverTimestamp(),
  actualizado_en: serverTimestamp(),
});

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedScenario(env);
});
afterAll(async () => {
  await env.cleanup();
});

describe('perfil de cuenta (user.service)', () => {
  it('ensureUserProfile crea users/{uid} con los valores por defecto', async () => {
    await assertSucceeds(setDoc(doc(dbAs(env, U.out), `users/${U.out}`), perfilNuevo(U.out)));
  });

  it('completar perfil y preferencias', async () => {
    const db = dbAs(env, U.out);
    await setDoc(doc(db, `users/${U.out}`), perfilNuevo(U.out));
    await assertSucceeds(
      updateDoc(doc(db, `users/${U.out}`), {
        nombre: 'Ana',
        apellidos: 'García',
        telefono: '+34 600 111 222',
        perfil_completo: true,
        idioma: 'en',
        tema: 'dark',
        rol_activo: 'jugador',
        actualizado_en: serverTimestamp(),
      }),
    );
  });
});

describe('alta de club (club.service.createClub)', () => {
  it('el batch completo de la app, incluida la actualización del perfil', async () => {
    const db = dbAs(env, U.out);
    await setDoc(doc(db, `users/${U.out}`), perfilNuevo(U.out));
    const clubRef = doc(collection(db, 'clubs'));
    const personaRef = doc(collection(db, `clubs/${clubRef.id}/personas`));
    const batch = writeBatch(db);
    batch.set(clubRef, { ...clubData('CD Demo', 'QWER5678'), ...auditCreate(U.out) });
    batch.set(doc(db, 'codigos_invitacion/QWER5678'), {
      club_uid: clubRef.id,
      club_nombre: 'CD Demo',
      creado_por: U.out,
      creado_en: serverTimestamp(),
    });
    batch.set(personaRef, {
      ...personaData('Ana', { roles: ['coordinador'], user: U.out }),
      email: `${U.out}@test.local`,
      ...auditCreate(U.out),
    });
    batch.set(doc(db, `clubs/${clubRef.id}/miembros/${U.out}`), {
      ...miembroData(personaRef.id, { roles: ['coordinador'] }),
      ...auditCreate(U.out),
    });
    batch.set(doc(collection(db, `clubs/${clubRef.id}/auditoria`)), {
      actor_uid: U.out,
      accion: 'alta_club',
      entidad: 'club',
      entidad_uid: clubRef.id,
      timestamp: serverTimestamp(),
    });
    batch.update(doc(db, `users/${U.out}`), {
      nombre: 'Ana',
      apellidos: 'García',
      club_ids: arrayUnion(clubRef.id),
      club_activo_uid: clubRef.id,
      rol_activo: 'coordinador',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });
});

describe('unirse a un club (club.service)', () => {
  it('solicitud + perfil en un batch; después abandonarla', async () => {
    const db = dbAs(env, U.out);
    await setDoc(doc(db, `users/${U.out}`), perfilNuevo(U.out));
    const join = writeBatch(db);
    join.set(doc(db, path(`solicitudes/${U.out}`)), {
      email: `${U.out}@test.local`,
      nombre: 'Ana García',
      estado: 'pendiente',
      ...auditCreate(U.out),
    });
    join.update(doc(db, `users/${U.out}`), {
      nombre: 'Ana',
      apellidos: 'García',
      club_ids: arrayUnion(C),
      club_activo_uid: C,
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(join.commit());

    await assertSucceeds(deleteDoc(doc(db, path(`solicitudes/${U.out}`))));
    await assertSucceeds(
      updateDoc(doc(db, `users/${U.out}`), {
        club_ids: arrayRemove(C),
        club_activo_uid: null,
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  it('un miembro existente no puede volver a solicitar', async () => {
    await assertFails(
      setDoc(doc(dbAs(env, U.jug), path(`solicitudes/${U.jug}`)), {
        email: `${U.jug}@test.local`,
        nombre: 'Jug',
        estado: 'pendiente',
        ...auditCreate(U.jug),
      }),
    );
  });

  it('una solicitud rechazada no la borra el solicitante', async () => {
    await seedDoc(env, path(`solicitudes/${U.out}`), {
      email: 'x',
      nombre: 'x',
      estado: 'rechazada',
    });
    await assertFails(deleteDoc(doc(dbAs(env, U.out), path(`solicitudes/${U.out}`))));
  });
});

describe('eliminar cuenta (account.service)', () => {
  it('el coordinador cuenta los coordinadores activos de su club', async () => {
    const q = query(
      collection(dbAs(env, U.coord), path('miembros')),
      where('eliminado_en', '==', null),
      where('roles', 'array-contains', 'coordinador'),
      where('estado', '==', 'activo'),
    );
    await assertSucceeds(getDocs(q));
  });

  it('desvincula la persona y borra el miembro en un batch; luego su perfil', async () => {
    const db = dbAs(env, U.jug);
    await seedDoc(env, `users/${U.jug}`, { email: `${U.jug}@test.local` });
    const batch = writeBatch(db);
    batch.update(doc(db, path(`personas/${P.jug}`)), { user_uid: null, ...auditSoftDelete(U.jug) });
    batch.delete(doc(db, path(`miembros/${U.jug}`)));
    await assertSucceeds(batch.commit());
    await assertSucceeds(deleteDoc(doc(db, `users/${U.jug}`)));
  });

  it('un usuario bloqueado también puede eliminar su cuenta', async () => {
    const db = dbAs(env, U.bloq);
    const batch = writeBatch(db);
    batch.update(doc(db, path(`personas/${P.bloq}`)), {
      user_uid: null,
      ...auditSoftDelete(U.bloq),
    });
    batch.delete(doc(db, path(`miembros/${U.bloq}`)));
    await assertSucceeds(batch.commit());
  });

  it('nadie desvincula la persona de otro', async () => {
    await assertFails(
      updateDoc(doc(dbAs(env, U.jug2), path(`personas/${P.jug}`)), {
        user_uid: null,
        ...auditSoftDelete(U.jug2),
      }),
    );
  });
});
