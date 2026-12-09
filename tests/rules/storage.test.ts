import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import { C, P, seedScenario, U } from './fixtures';
import { createRulesTestEnv, userCtx } from './helpers';

let env: RulesTestEnvironment;

const bytes = (size = 16) => new Uint8Array(size).fill(7);
const MB = 1024 * 1024;
const jpg = { contentType: 'image/jpeg' };
const pdf = { contentType: 'application/pdf' };

const storageAs = (uid: string) => userCtx(env, uid).storage();
const upload = (uid: string, p: string, data = bytes(), meta = jpg) =>
  uploadBytes(ref(storageAs(uid), p), data, meta);
const download = (uid: string, p: string) => getBytes(ref(storageAs(uid), p));

const medico = (jugador: string, docId = 'doc-1') => `clubs/${C}/medico/${jugador}/${docId}`;

beforeAll(async () => {
  env = await createRulesTestEnv();
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await seedScenario(env);
  await env.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), medico(P.jug)), bytes(), pdf);
    await uploadBytes(ref(ctx.storage(), `clubs/${C}/logo.png`), bytes(), {
      contentType: 'image/png',
    });
  });
});
afterAll(async () => {
  await env.cleanup();
});

describe('users/{uid}/avatar.jpg', () => {
  it('el propio usuario sube su avatar (imagen < 5 MB)', async () => {
    await assertSucceeds(upload(U.out, `users/${U.out}/avatar.jpg`));
  });

  it('no sube el de otro, ni ficheros que no son imagen o de 5 MB o más', async () => {
    await assertFails(upload(U.out, `users/${U.jug}/avatar.jpg`));
    await assertFails(upload(U.out, `users/${U.out}/avatar.jpg`, bytes(), pdf));
    await assertFails(upload(U.out, `users/${U.out}/avatar.jpg`, bytes(5 * MB)));
  });

  it('nadie sin autenticar lo escribe', async () => {
    await assertFails(
      uploadBytes(
        ref(env.unauthenticatedContext().storage(), `users/${U.out}/avatar.jpg`),
        bytes(),
        jpg,
      ),
    );
  });
});

describe('clubs/{c}/personas/{p}/avatar.jpg', () => {
  it('lo suben el coordinador y la propia persona', async () => {
    await assertSucceeds(upload(U.coord, `clubs/${C}/personas/${P.jug}/avatar.jpg`));
    await assertSucceeds(upload(U.jug, `clubs/${C}/personas/${P.jug}/avatar.jpg`));
  });

  it('no lo suben otros miembros ni personas ajenas al club', async () => {
    await assertFails(upload(U.coach, `clubs/${C}/personas/${P.jug}/avatar.jpg`));
    await assertFails(upload(U.fam2, `clubs/${C}/personas/${P.jug}/avatar.jpg`));
    await assertFails(upload(U.coordB, `clubs/${C}/personas/${P.jug}/avatar.jpg`));
  });
});

describe('clubs/{c}/logo.png', () => {
  it('lo sube el coordinador y lo leen los miembros activos', async () => {
    await assertSucceeds(
      upload(U.coord, `clubs/${C}/logo.png`, bytes(), { contentType: 'image/png' }),
    );
    await assertSucceeds(download(U.jug, `clubs/${C}/logo.png`));
  });

  it('nadie más lo sube; bloqueados y ajenos no lo leen', async () => {
    await assertFails(
      upload(U.coach, `clubs/${C}/logo.png`, bytes(), { contentType: 'image/png' }),
    );
    await assertFails(download(U.bloq, `clubs/${C}/logo.png`));
    await assertFails(download(U.out, `clubs/${C}/logo.png`));
  });
});

describe('clubs/{c}/medico/{jugador}/{docId}', () => {
  it('leen coordinador, entrenador del jugador, el jugador y su familia', async () => {
    for (const uid of [U.coord, U.coach, U.jug, U.fam])
      await assertSucceeds(download(uid, medico(P.jug)));
  });

  it('no leen ayudante, staff ajeno, otros jugadores ni otras familias', async () => {
    for (const uid of [U.asist, U.coach2, U.jug2, U.fam2, U.out])
      await assertFails(download(uid, medico(P.jug)));
  });

  it('suben el familiar y el coordinador (PDF o imagen < 10 MB)', async () => {
    await assertSucceeds(upload(U.fam, medico(P.jug, 'doc-2'), bytes(), pdf));
    await assertSucceeds(upload(U.coord, medico(P.jug, 'doc-3'), bytes(), jpg));
  });

  it('no suben el staff ni otras familias; tampoco ejecutables ni ficheros de 10 MB', async () => {
    await assertFails(upload(U.coach, medico(P.jug, 'doc-4'), bytes(), pdf));
    await assertFails(upload(U.fam2, medico(P.jug, 'doc-5'), bytes(), pdf));
    await assertFails(
      upload(U.fam, medico(P.jug, 'doc-6'), bytes(), { contentType: 'application/x-msdownload' }),
    );
    await assertFails(upload(U.fam, medico(P.jug, 'doc-7'), bytes(10 * MB), pdf));
  });

  it('borra (borrado real) solo el coordinador', async () => {
    await assertFails(deleteObject(ref(storageAs(U.fam), medico(P.jug))));
    await assertSucceeds(deleteObject(ref(storageAs(U.coord), medico(P.jug))));
  });
});

describe('regla final', () => {
  it('deniega cualquier otra ruta', async () => {
    await assertFails(upload(U.coord, `clubs/${C}/otros/fichero.jpg`));
    await assertFails(upload(U.coord, 'publico/fichero.jpg'));
    await assertFails(download(U.coord, `clubs/${C}/otros/fichero.jpg`));
  });
});
