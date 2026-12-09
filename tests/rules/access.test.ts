import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { C, club, P, path, seedScenario, U } from './fixtures';
import { anonDb, createRulesTestEnv, dbAs, seedDoc } from './helpers';

let env: RulesTestEnvironment;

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

describe('no autenticado', () => {
  it('no lee ni escribe nada', async () => {
    const db = anonDb(env);
    await assertFails(getDoc(doc(db, club())));
    await assertFails(getDoc(doc(db, path(`personas/${P.jug}`))));
    await assertFails(getDoc(doc(db, `users/${U.jug}`)));
    await assertFails(getDoc(doc(db, 'codigos_invitacion/ABCD1234')));
    await assertFails(getDocs(collection(db, path('equipos'))));
    await assertFails(setDoc(doc(db, `users/${U.jug}`), { email: 'x@test.local' }));
    await assertFails(setDoc(doc(db, path('equipos/eq-x')), { nombre: 'X' }));
  });
});

describe('users/{uid}: solo el propio usuario', () => {
  const user = (uid: string) => ({
    email: `${uid}@test.local`,
    idioma: null,
    tema: 'system',
    club_ids: [],
  });

  it('el usuario crea, lee y actualiza su documento', async () => {
    const db = dbAs(env, U.out);
    await assertSucceeds(setDoc(doc(db, `users/${U.out}`), user(U.out)));
    await assertSucceeds(getDoc(doc(db, `users/${U.out}`)));
    await assertSucceeds(updateDoc(doc(db, `users/${U.out}`), { tema: 'dark', idioma: 'en' }));
  });

  it('no lee ni escribe el de otro usuario', async () => {
    await seedDoc(env, `users/${U.jug}`, user(U.jug));
    const db = dbAs(env, U.coord);
    await assertFails(getDoc(doc(db, `users/${U.jug}`)));
    await assertFails(setDoc(doc(db, `users/${U.jug}`), user(U.jug)));
  });

  it('rechaza valores fuera de catálogo', async () => {
    const db = dbAs(env, U.out);
    await assertFails(setDoc(doc(db, `users/${U.out}`), { ...user(U.out), tema: 'neon' }));
    await assertFails(setDoc(doc(db, `users/${U.out}`), { ...user(U.out), es_admin: true }));
  });

  it('la bandeja solo admite marcar como leída; la crean las Cloud Functions', async () => {
    await seedDoc(env, `users/${U.jug}/notificaciones/n-1`, {
      tipo: 'gol',
      leida: false,
      titulo_key: 'k',
    });
    const db = dbAs(env, U.jug);
    await assertSucceeds(updateDoc(doc(db, `users/${U.jug}/notificaciones/n-1`), { leida: true }));
    await assertFails(
      updateDoc(doc(db, `users/${U.jug}/notificaciones/n-1`), { titulo_key: 'otra' }),
    );
    await assertFails(addDoc(collection(db, `users/${U.jug}/notificaciones`), { leida: false }));
    await assertFails(getDoc(doc(dbAs(env, U.fam), `users/${U.jug}/notificaciones/n-1`)));
  });

  it('el usuario registra sus dispositivos de push', async () => {
    const db = dbAs(env, U.jug);
    await assertSucceeds(
      setDoc(doc(db, `users/${U.jug}/dispositivos/tok-1`), {
        expo_push_token: 'ExponentPushToken[abc]',
        plataforma: 'android',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(dbAs(env, U.fam), `users/${U.jug}/dispositivos/tok-2`), {
        expo_push_token: 'x',
        plataforma: 'ios',
      }),
    );
    await assertFails(
      setDoc(doc(db, `users/${U.jug}/dispositivos/tok-3`), {
        expo_push_token: 'ExponentPushToken[abc]',
        plataforma: 'web',
      }),
    );
    // Al cerrar sesión borra su dispositivo; nadie más puede.
    await assertFails(deleteDoc(doc(dbAs(env, U.fam), `users/${U.jug}/dispositivos/tok-1`)));
    await assertSucceeds(deleteDoc(doc(db, `users/${U.jug}/dispositivos/tok-1`)));
  });

  it('los recibos de push son solo de las Cloud Functions', async () => {
    await seedDoc(env, 'push_recibos/t-1', {
      ticket_id: 't-1',
      dispositivo: `users/${U.jug}/dispositivos/tok-1`,
    });
    await env.withSecurityRulesDisabled(async (ctx) => {
      await assertSucceeds(getDoc(doc(ctx.firestore(), 'push_recibos/t-1')));
    });
    const db = dbAs(env, U.jug);
    await assertFails(getDoc(doc(db, 'push_recibos/t-1')));
    await assertFails(setDoc(doc(db, 'push_recibos/t-2'), { ticket_id: 't-2' }));
    await assertFails(deleteDoc(doc(dbAs(env, U.coord), 'push_recibos/t-1')));
  });
});

describe('miembros bloqueados, pendientes y ajenos', () => {
  it('un miembro activo lee los datos del club', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, U.jug), club())));
    await assertSucceeds(getDocs(collection(dbAs(env, U.jug), path('equipos'))));
  });

  it('un usuario bloqueado no lee nada del club', async () => {
    const db = dbAs(env, U.bloq);
    await assertFails(getDoc(doc(db, club())));
    await assertFails(getDoc(doc(db, path('equipos/eq-1'))));
    await assertFails(getDoc(doc(db, path('entrenamientos/ent-1'))));
    await assertFails(getDoc(doc(db, path(`personas/${P.jug}`))));
  });

  it('un usuario pendiente no lee nada del club', async () => {
    const db = dbAs(env, U.pend);
    await assertFails(getDoc(doc(db, club())));
    await assertFails(getDocs(collection(db, path('equipos'))));
  });

  it('bloqueado y pendiente sí ven su propio miembro / solicitud (pantalla LockedProfile)', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, U.bloq), path(`miembros/${U.bloq}`))));
    await assertSucceeds(getDoc(doc(dbAs(env, U.pend), path(`solicitudes/${U.pend}`))));
  });

  it('un usuario sin club no lee el club ni sus personas', async () => {
    const db = dbAs(env, U.out);
    await assertFails(getDoc(doc(db, club())));
    await assertFails(getDocs(collection(db, path('personas'))));
  });

  it('un coordinador de otro club no lee este club', async () => {
    await assertFails(getDoc(doc(dbAs(env, U.coordB), club())));
  });
});

describe('auditoria: solo create, lectura del coordinador', () => {
  const registro = (actor: string) => ({
    actor_uid: actor,
    accion: 'cambio_roles',
    entidad: 'persona',
    entidad_uid: P.jug,
    timestamp: serverTimestamp(),
  });

  it('un miembro activo crea registros a su nombre', async () => {
    await assertSucceeds(
      addDoc(collection(dbAs(env, U.coach), path('auditoria')), registro(U.coach)),
    );
  });

  it('no se crea a nombre de otro ni con acción fuera de catálogo', async () => {
    const db = dbAs(env, U.coach);
    await assertFails(addDoc(collection(db, path('auditoria')), registro(U.coord)));
    await assertFails(
      addDoc(collection(db, path('auditoria')), { ...registro(U.coach), accion: 'hackeo' }),
    );
  });

  it('nadie la actualiza ni la borra, ni siquiera el coordinador', async () => {
    const db = dbAs(env, U.coord);
    await assertFails(updateDoc(doc(db, path('auditoria/aud-1')), { resumen: 'cambiado' }));
    await assertFails(deleteDoc(doc(db, path('auditoria/aud-1'))));
  });

  it('solo el coordinador la lee', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, U.coord), path('auditoria/aud-1'))));
    await assertFails(getDoc(doc(dbAs(env, U.coach), path('auditoria/aud-1'))));
    await assertFails(getDocs(collection(dbAs(env, U.jug), path('auditoria'))));
  });
});

describe('codigos_invitacion', () => {
  it('un usuario verificado obtiene un código concreto', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, U.out), 'codigos_invitacion/ABCD1234')));
  });

  it('nadie lista los códigos (no se pueden enumerar clubes)', async () => {
    await assertFails(getDocs(collection(dbAs(env, U.out), 'codigos_invitacion')));
    await assertFails(getDocs(collection(dbAs(env, U.coord), 'codigos_invitacion')));
  });

  it('un usuario sin email verificado no lo consulta', async () => {
    const db = env.authenticatedContext('u-noverif', { email_verified: false }).firestore();
    await assertFails(getDoc(doc(db, 'codigos_invitacion/ABCD1234')));
  });

  it('solo el coordinador del club lo borra', async () => {
    await assertFails(deleteDoc(doc(dbAs(env, U.coach), 'codigos_invitacion/ABCD1234')));
    await assertSucceeds(deleteDoc(doc(dbAs(env, U.coord), 'codigos_invitacion/ABCD1234')));
  });

  it(`el código apunta al club ${C}`, async () => {
    const snap = await getDoc(doc(dbAs(env, U.out), 'codigos_invitacion/ABCD1234'));
    if (snap.data()?.club_uid !== C) throw new Error('club_uid inesperado');
  });
});
