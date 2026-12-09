import { describe, expect, it } from 'vitest';

import { ErrorAccion, responderDesdeNotificacion } from '../src/notifications/acciones';
import { recordarPendientes, validarRecordatorio } from '../src/notifications/recordar';
import { baseDatos, hayEmulador, montarClub, pushesDe, pushFalso, ts, type Club } from './emulador';

const db = hayEmulador ? baseDatos() : (null as never);
const AHORA = new Date('2026-12-03T10:00:00Z');

async function convocatoria(c: Club, extra: Record<string, unknown> = {}) {
  await db.doc(`clubs/${c.club}/convocatorias/partido_p1`).set({
    equipo_uid: 'eq-1',
    estado: 'publicada',
    cierre_respuestas_en: ts('2026-12-05T10:00:00Z'),
    jugadores_uids: ['p-ana', 'p-ben'],
    jugadores_externos_uids: [],
    ...extra,
  });
}

const datos = (c: Club, jugadorUid: string, estado: 'confirmada' | 'rechazada') => ({
  clubUid: c.club,
  convocatoriaUid: 'partido_p1',
  jugadorUid,
  estado,
});

const respuesta = (c: Club, jugador: string) =>
  db.doc(`clubs/${c.club}/convocatorias/partido_p1/respuestas/${jugador}`).get();

async function codigo(promesa: Promise<unknown>): Promise<string> {
  try {
    await promesa;
    return 'ok';
  } catch (error) {
    if (error instanceof ErrorAccion) return error.codigo;
    throw error;
  }
}

describe.skipIf(!hayEmulador)('responder desde la notificación (emulador)', () => {
  it('el jugador confirma: crea la respuesta con auditoría y respondido_por', async () => {
    const c = await montarClub(db);
    await convocatoria(c);
    expect(
      await responderDesdeNotificacion(db, c.u.ana, datos(c, 'p-ana', 'confirmada'), AHORA),
    ).toEqual({ estado: 'confirmada', cambiada: true });
    const r = await respuesta(c, 'p-ana');
    expect(r.data()).toMatchObject({
      equipo_uid: 'eq-1',
      jugador_uid: 'p-ana',
      estado: 'confirmada',
      respondido_por: 'p-ana',
      creado_por: c.u.ana,
      actualizado_por: c.u.ana,
      eliminado_en: null,
    });
  });

  it('la familia responde por su tutelado; repetir no cambia nada y «No puedo» borra el motivo', async () => {
    const c = await montarClub(db);
    await convocatoria(c);
    await db
      .doc(`clubs/${c.club}/convocatorias/partido_p1/respuestas/p-ben`)
      .set({ estado: 'rechazada', motivo: 'viaje', comentario: 'x', respondido_por: 'p-madre' });
    expect(
      (await responderDesdeNotificacion(db, c.u.madre, datos(c, 'p-ben', 'rechazada'), AHORA))
        .cambiada,
    ).toBe(false);
    await responderDesdeNotificacion(db, c.u.madre, datos(c, 'p-ben', 'confirmada'), AHORA);
    await responderDesdeNotificacion(db, c.u.madre, datos(c, 'p-ben', 'rechazada'), AHORA);
    expect((await respuesta(c, 'p-ben')).data()).toMatchObject({
      estado: 'rechazada',
      motivo: null,
      comentario: null,
      respondido_por: 'p-madre',
    });
  });

  it('«No puedo (motivo)»: guarda lo escrito con el motivo «otro»; un motivo nuevo la actualiza (BL-21)', async () => {
    const c = await montarClub(db);
    await convocatoria(c);
    const conMotivo = (comentario: string) => ({
      ...datos(c, 'p-ana', 'rechazada'),
      comentario,
    });
    expect(await responderDesdeNotificacion(db, c.u.ana, conMotivo('Examen'), AHORA)).toEqual({
      estado: 'rechazada',
      cambiada: true,
    });
    expect((await respuesta(c, 'p-ana')).data()).toMatchObject({
      estado: 'rechazada',
      motivo: 'otro',
      comentario: 'Examen',
    });
    // El mismo motivo otra vez no cambia nada; uno distinto, sí.
    expect(
      (await responderDesdeNotificacion(db, c.u.ana, conMotivo('Examen'), AHORA)).cambiada,
    ).toBe(false);
    expect(
      (await responderDesdeNotificacion(db, c.u.ana, conMotivo('Viaje con el colegio'), AHORA))
        .cambiada,
    ).toBe(true);
    expect((await respuesta(c, 'p-ana')).data()).toMatchObject({
      motivo: 'otro',
      comentario: 'Viaje con el colegio',
    });
    // «Confirmar» después borra el motivo.
    await responderDesdeNotificacion(db, c.u.ana, datos(c, 'p-ana', 'confirmada'), AHORA);
    expect((await respuesta(c, 'p-ana')).data()).toMatchObject({
      estado: 'confirmada',
      motivo: null,
      comentario: null,
    });
  });

  it('rechaza a quien no es el jugador ni su familia activa', async () => {
    const c = await montarClub(db);
    await convocatoria(c);
    expect(
      await codigo(responderDesdeNotificacion(db, c.u.ana, datos(c, 'p-ben', 'confirmada'), AHORA)),
    ).toBe('permission-denied');
    expect(
      await codigo(
        responderDesdeNotificacion(db, c.u.bloq, datos(c, 'p-ben', 'confirmada'), AHORA),
      ),
    ).toBe('permission-denied');
    expect(
      await codigo(responderDesdeNotificacion(db, c.u.ent, datos(c, 'p-ana', 'confirmada'), AHORA)),
    ).toBe('permission-denied');
    expect((await respuesta(c, 'p-ben')).exists).toBe(false);
  });

  it('rechaza convocatorias cerradas, no publicadas o sin el jugador', async () => {
    const c = await montarClub(db);
    await convocatoria(c, { cierre_respuestas_en: ts('2026-12-03T09:00:00Z') });
    expect(
      await codigo(responderDesdeNotificacion(db, c.u.ana, datos(c, 'p-ana', 'confirmada'), AHORA)),
    ).toBe('failed-precondition');
    await convocatoria(c, { estado: 'cancelada' });
    expect(
      await codigo(responderDesdeNotificacion(db, c.u.ana, datos(c, 'p-ana', 'confirmada'), AHORA)),
    ).toBe('failed-precondition');
    await convocatoria(c, { jugadores_uids: ['p-ben'] });
    expect(
      await codigo(responderDesdeNotificacion(db, c.u.ana, datos(c, 'p-ana', 'confirmada'), AHORA)),
    ).toBe('failed-precondition');
  });
});

describe.skipIf(!hayEmulador)('callable responderConvocatoria (emulador)', () => {
  it('exige sesión, valida los datos y traduce los errores a HttpsError', async () => {
    process.env.GCLOUD_PROJECT ??= 'demo-futbolgestor';
    const { responderConvocatoria } = await import('../src/index.js');
    const c = await montarClub(db);
    // La callable usa la hora real: sin cierre de respuestas.
    await convocatoria(c, { cierre_respuestas_en: null });
    const llamar = (uid: string | null, data: unknown) =>
      responderConvocatoria.run({
        data,
        auth: uid ? { uid, token: {} as never, rawToken: '' } : undefined,
        rawRequest: {} as never,
        acceptsStreaming: false,
      });
    const error = async (p: Promise<unknown>) =>
      p.then(
        () => 'ok',
        (e: { code?: string }) => e.code,
      );

    expect(await error(llamar(null, datos(c, 'p-ana', 'confirmada')))).toBe('unauthenticated');
    expect(await error(llamar(c.u.ana, { estado: 'quizá' }))).toBe('invalid-argument');
    expect(await error(llamar(c.u.ana, datos(c, 'p-ben', 'confirmada')))).toBe('permission-denied');
    await expect(llamar(c.u.ana, datos(c, 'p-ana', 'rechazada'))).resolves.toEqual({
      estado: 'rechazada',
      cambiada: true,
    });
  });
});

describe.skipIf(!hayEmulador)('recordar a pendientes (emulador)', () => {
  const pendientes = async (c: Club) => {
    const col = db.collection(`clubs/${c.club}/convocatorias/partido_p1/respuestas`);
    await col.doc('p-ana').set({ estado: 'pendiente' });
    await col.doc('p-ben').set({ estado: 'confirmada' });
  };

  it('el entrenador avisa a los pendientes y sus familias, una vez por hora', async () => {
    const c = await montarClub(db);
    await convocatoria(c, {
      evento_tipo: 'partido',
      titulo: 'CD Rival',
      fecha_evento: ts('2026-12-06T10:00:00Z'),
    });
    await pendientes(c);
    const push = pushFalso();
    const datos = { clubUid: c.club, convocatoriaUid: 'partido_p1' };
    expect(await recordarPendientes(db, push, c.u.ent, datos, AHORA)).toEqual({
      pendientes: 1,
      notificados: 1,
    });
    expect(pushesDe(push, c.u.ana)[0]).toMatchObject({
      title: 'Falta tu respuesta · Ana Pérez',
      categoryId: 'convocatoria',
    });
    expect(pushesDe(push, c.u.madre)).toHaveLength(1);
    expect(pushesDe(push, c.u.ent)).toEqual([]);

    // Segunda pulsación en la misma hora: no se repite, pero cuenta como avisado.
    expect(await recordarPendientes(db, push, c.u.ayu, datos, AHORA)).toEqual({
      pendientes: 1,
      notificados: 1,
    });
    expect(push.enviados).toHaveLength(2);
  });

  it('solo el staff del equipo o un coordinador, con la convocatoria abierta', async () => {
    const c = await montarClub(db);
    await convocatoria(c);
    await pendientes(c);
    const datos = { clubUid: c.club, convocatoriaUid: 'partido_p1' };
    const push = pushFalso();
    expect(await codigo(recordarPendientes(db, push, c.u.madre, datos, AHORA))).toBe(
      'permission-denied',
    );
    expect(await codigo(recordarPendientes(db, push, c.u.coord, datos, AHORA))).toBe('ok');
    await convocatoria(c, { estado: 'cerrada' });
    expect(await codigo(recordarPendientes(db, push, c.u.ent, datos, AHORA))).toBe(
      'failed-precondition',
    );
    expect(() => validarRecordatorio({ clubUid: 'a/b', convocatoriaUid: 'x' })).toThrow(
      ErrorAccion,
    );
  });

  it('sin pendientes no envía nada', async () => {
    const c = await montarClub(db);
    await convocatoria(c);
    const push = pushFalso();
    expect(
      await recordarPendientes(
        db,
        push,
        c.u.ent,
        { clubUid: c.club, convocatoriaUid: 'partido_p1' },
        AHORA,
      ),
    ).toEqual({ pendientes: 0, notificados: 0 });
    expect(push.enviados).toEqual([]);
  });
});
