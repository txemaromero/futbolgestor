import { describe, expect, it } from 'vitest';

import { notificar, type Envio } from '../src/notifications/notificar';
import {
  baseDatos,
  bandeja,
  hayEmulador,
  montarClub,
  pushFalso,
  pushesDe,
  token,
} from './emulador';

const db = hayEmulador ? baseDatos() : (null as never);

const envio = (club: string, extra: Partial<Envio> = {}): Envio => ({
  id: 'gol_p1_i1',
  clubUid: club,
  tipo: 'gol',
  tituloKey: 'push.gol.propio',
  cuerpoKey: 'push.gol.cuerpo',
  params: {
    evento_tipo: 'partido',
    titulo: 'CD Rival',
    equipo: 'Alevín A',
    marcador: '1-0',
    minuto: 12,
  },
  ref: { tipo: 'partido', uid: 'p1' },
  ...extra,
});

describe.skipIf(!hayEmulador)('notificar (emulador)', () => {
  it('crea la bandeja y un push por dispositivo, en el idioma de cada destinatario', async () => {
    const { club, u } = await montarClub(db);
    const push = pushFalso();
    const [r] = await notificar(db, push, [
      { destinatarios: [u.ana, u.madre, u.ana], envio: envio(club) },
    ]);
    expect(r?.bandeja.sort()).toEqual([u.ana, u.madre].sort());
    expect(r?.push.sort()).toEqual([u.ana, u.madre].sort());

    const [n] = await bandeja(db, u.ana);
    expect(n).toMatchObject({
      id: 'gol_p1_i1',
      club_uid: club,
      tipo: 'gol',
      titulo_key: 'push.gol.propio',
      cuerpo_key: 'push.gol.cuerpo',
      ref: { tipo: 'partido', uid: 'p1' },
      prioridad: 'normal',
      leida: false,
    });
    expect(pushesDe(push, u.ana)[0]).toMatchObject({
      title: '¡Gol! 1-0',
      body: 'Alevín A vs CD Rival, minuto 12.',
      channelId: 'default',
      sound: 'default',
      data: {
        url: `futbolgestor://n/${club}/partido/p1`,
        club_uid: club,
        tipo: 'gol',
        ref_tipo: 'partido',
        ref_uid: 'p1',
        notificacion_uid: 'gol_p1_i1',
      },
    });
    expect(pushesDe(push, u.ana)[0]).not.toHaveProperty('categoryId');
    expect(pushesDe(push, u.madre)[0]?.title).toBe('Goal! 1-0');

    // Los tickets aceptados quedan para revisar su recibo.
    const recibos = await db
      .collection('push_recibos')
      .where('dispositivo', '==', `users/${u.ana}/dispositivos/d1`)
      .get();
    expect(recibos.size).toBe(1);
  });

  it('con el perfil en «Idioma del dispositivo», cada móvil lo recibe en el suyo (BL-27)', async () => {
    const { club, u } = await montarClub(db);
    const otro = `ExponentPushToken[${u.ana}-2]`;
    await db.doc(`users/${u.ana}`).update({ idioma: null });
    await db.doc(`users/${u.ana}/dispositivos/d1`).update({ idioma: 'en' });
    await db.doc(`users/${u.ana}/dispositivos/d2`).set({
      expo_push_token: otro,
      plataforma: 'ios',
      idioma: 'es',
    });
    // Perfil en español, móvil en inglés: manda el perfil.
    await db.doc(`users/${u.madre}`).update({ idioma: 'es' });
    await db.doc(`users/${u.madre}/dispositivos/d1`).update({ idioma: 'en' });
    // Perfil sin elegir y un móvil registrado antes de guardar el idioma: español.
    await db.doc(`users/${u.ent}`).update({ idioma: null });

    const push = pushFalso();
    await notificar(db, push, [{ destinatarios: [u.ana, u.madre, u.ent], envio: envio(club) }]);
    expect(pushesDe(push, u.ana)[0]?.title).toBe('Goal! 1-0');
    expect(push.enviados.find((m) => m.to === otro)?.title).toBe('¡Gol! 1-0');
    expect(pushesDe(push, u.madre)[0]?.title).toBe('¡Gol! 1-0');
    expect(pushesDe(push, u.ent)[0]?.title).toBe('¡Gol! 1-0');
  });

  it('las fechas del push, en la zona horaria del club (BL-20)', async () => {
    const { club, u } = await montarClub(db);
    const fecha = {
      tituloKey: 'push.evento_cancelado.titulo',
      cuerpoKey: 'push.evento_cancelado.cuerpo',
      params: {
        evento_tipo: 'entrenamiento',
        titulo: 'Técnica',
        fecha_ms: Date.UTC(2026, 11, 8, 17),
      },
    };
    const push = pushFalso();
    await notificar(db, push, [
      { destinatarios: [u.ana], envio: envio(club, { ...fecha, id: 'peninsula' }) },
    ]);
    expect(pushesDe(push, u.ana)[0]?.body).toMatch(/^Técnica, .*18:00\.$/);

    await db.doc(`clubs/${club}`).update({ configuracion: { zona_horaria: 'Atlantic/Canary' } });
    const canarias = pushFalso();
    await notificar(db, canarias, [
      { destinatarios: [u.ana], envio: envio(club, { ...fecha, id: 'canarias' }) },
    ]);
    expect(pushesDe(canarias, u.ana)[0]?.body).toMatch(/^Técnica, .*17:00\.$/);
  });

  it('un reintento no duplica la bandeja ni reenvía el push', async () => {
    const { club, u } = await montarClub(db);
    const push = pushFalso();
    await notificar(db, push, [{ destinatarios: [u.ana], envio: envio(club) }]);
    const [r] = await notificar(db, push, [{ destinatarios: [u.ana], envio: envio(club) }]);
    expect(r).toEqual({ bandeja: [], push: [], repetidos: [u.ana] });
    expect(push.enviados).toHaveLength(1);
    expect(await bandeja(db, u.ana)).toHaveLength(1);
  });

  it('respeta la preferencia del tipo y excluye al autor', async () => {
    const { club, u } = await montarClub(db);
    await db.doc(`users/${u.ana}`).update({ preferencias_notificacion: { partidos: false } });
    const push = pushFalso();
    const [r] = await notificar(
      db,
      push,
      [{ destinatarios: [u.ana, u.madre, u.ent], envio: envio(club) }],
      { actorUid: u.ent },
    );
    expect(r?.bandeja).toEqual([u.madre]);
    expect(await bandeja(db, u.ana)).toEqual([]);
    expect(await bandeja(db, u.ent)).toEqual([]);

    // Sin preferencia asociada (solicitud de acceso) siempre se envía.
    const [s] = await notificar(db, push, [
      {
        destinatarios: [u.ana],
        envio: envio(club, {
          id: 'sol-1',
          tipo: 'solicitud_acceso',
          tituloKey: 'push.solicitud_acceso.titulo',
          cuerpoKey: 'push.solicitud_acceso.cuerpo',
          params: { nombre: 'Leo' },
          ref: { tipo: 'solicitud', uid: 'leo' },
        }),
      },
    ]);
    expect(s?.bandeja).toEqual([u.ana]);
  });

  it('prioridad alta: canal y sonido de urgencia; acciones en la convocatoria', async () => {
    const { club, u } = await montarClub(db);
    const push = pushFalso();
    await notificar(db, push, [
      {
        destinatarios: [u.ana],
        envio: envio(club, {
          id: 'cambio-1',
          tipo: 'cambio_evento',
          tituloKey: 'push.cambio_evento.titulo',
          cuerpoKey: 'push.cambio_evento.cuerpo',
          params: {
            evento_tipo: 'entrenamiento',
            titulo: 'Técnica',
            fecha_ms: 0,
            lugar: 'Campo 2',
          },
          ref: { tipo: 'entrenamiento', uid: 'e1' },
        }),
      },
      {
        destinatarios: [u.ana],
        envio: envio(club, {
          id: 'conv-1',
          tipo: 'convocatoria_publicada',
          tituloKey: 'push.convocatoria_publicada.titulo',
          cuerpoKey: 'push.convocatoria_publicada.cuerpo',
          params: { jugador: 'Ana Pérez', evento_tipo: 'partido', titulo: 'Rival', fecha_ms: 0 },
          ref: { tipo: 'convocatoria', uid: 'partido_p1' },
          jugadorUid: 'p-ana',
        }),
      },
    ]);
    const mensajes = pushesDe(push, u.ana);
    const cambio = mensajes.find((m) => m.data.tipo === 'cambio_evento');
    const conv = mensajes.find((m) => m.data.tipo === 'convocatoria_publicada');
    expect(cambio).toMatchObject({ channelId: 'urgente', sound: 'urgente.wav', priority: 'high' });
    expect(conv).toMatchObject({ categoryId: 'convocatoria', data: { jugador_uid: 'p-ana' } });
    expect((await bandeja(db, u.ana)).find((n) => n.id === 'cambio-1')?.prioridad).toBe('alta');
  });

  it('borra los dispositivos con DeviceNotRegistered e ignora tokens no válidos', async () => {
    const { club, u } = await montarClub(db);
    await db.doc(`users/${u.ana}/dispositivos/d2`).set({ expo_push_token: 'basura' });
    const push = pushFalso();
    push.ticket = (m) =>
      m.to === token(u.ana)
        ? { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } }
        : { status: 'ok', id: 't-ok' };
    const [r] = await notificar(db, push, [{ destinatarios: [u.ana], envio: envio(club) }]);
    expect(push.enviados).toHaveLength(1);
    expect(r?.push).toEqual([]);
    expect(r?.bandeja).toEqual([u.ana]);
    expect((await db.doc(`users/${u.ana}/dispositivos/d1`).get()).exists).toBe(false);
    expect((await db.doc(`users/${u.ana}/dispositivos/d2`).get()).exists).toBe(true);
  });

  it('sin destinatarios no lee ni envía nada', async () => {
    const push = pushFalso();
    expect(await notificar(db, push, [{ destinatarios: [], envio: envio('x') }])).toEqual([
      { bandeja: [], push: [], repetidos: [] },
    ]);
    expect(push.enviados).toEqual([]);
  });
});
