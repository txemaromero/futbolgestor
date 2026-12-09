import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { seedScenario, U } from './fixtures';
import { createRulesTestEnv, dbAs } from './helpers';

/**
 * BL-27 (ADR-0090): el dispositivo guarda el idioma del móvil (`es` o `en`, opcional) para que
 * los push salgan en ese idioma cuando el perfil sigue al del dispositivo. Solo lo escribe el
 * propio usuario, como el resto del dispositivo.
 */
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

const dispositivo = (idioma?: unknown) => ({
  expo_push_token: 'ExponentPushToken[abc]',
  plataforma: 'android',
  ...(idioma === undefined ? {} : { idioma }),
  actualizado_en: serverTimestamp(),
});

describe('idioma del dispositivo (BL-27)', () => {
  it('el usuario guarda el idioma de su móvil (español o inglés) o ninguno', async () => {
    const db = dbAs(env, U.jug);
    await assertSucceeds(setDoc(doc(db, `users/${U.jug}/dispositivos/tok-en`), dispositivo('en')));
    await assertSucceeds(setDoc(doc(db, `users/${U.jug}/dispositivos/tok-es`), dispositivo('es')));
    await assertSucceeds(setDoc(doc(db, `users/${U.jug}/dispositivos/tok-0`), dispositivo()));
    // Cambia el idioma del móvil: vuelve a registrarlo.
    await assertSucceeds(setDoc(doc(db, `users/${U.jug}/dispositivos/tok-en`), dispositivo('es')));
  });

  it('no admite otros idiomas ni que otro usuario lo escriba', async () => {
    const db = dbAs(env, U.jug);
    for (const idioma of ['fr', 'ES', '', 1, true]) {
      await assertFails(setDoc(doc(db, `users/${U.jug}/dispositivos/tok-x`), dispositivo(idioma)));
    }
    await assertFails(
      setDoc(doc(dbAs(env, U.fam), `users/${U.jug}/dispositivos/tok-en`), dispositivo('en')),
    );
  });
});
