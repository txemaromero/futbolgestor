import { describe, expect, it } from 'vitest';

import {
  accionRespuesta,
  respuestaDeAccion,
  datosPush,
  derivarParametros,
  destinoNotificacion,
  eventoDeConvocatoria,
  idDispositivo,
  parsearUrlNotificacion,
  rolParaNotificacion,
  urlNotificacion,
} from './bandeja';

describe('deep links de las notificaciones', () => {
  it('lee el esquema propio y las URL de desarrollo de Expo', () => {
    expect(parsearUrlNotificacion('futbolgestor://n/club-a/partido/p1')).toEqual({
      clubUid: 'club-a',
      ref: { tipo: 'partido', uid: 'p1' },
    });
    expect(parsearUrlNotificacion('exp://192.168.1.10:8081/--/n/club-a/salud/s%201?x=1')).toEqual({
      clubUid: 'club-a',
      ref: { tipo: 'salud', uid: 's 1' },
    });
    expect(parsearUrlNotificacion('futbolgestor:///n/club-a/convocatoria/partido_p1/')).toEqual({
      clubUid: 'club-a',
      ref: { tipo: 'convocatoria', uid: 'partido_p1' },
    });
  });

  it('rechaza rutas, tipos o segmentos no válidos', () => {
    expect(parsearUrlNotificacion('futbolgestor://perfil')).toBeNull();
    expect(parsearUrlNotificacion('futbolgestor://n/club-a/otro/p1')).toBeNull();
    expect(parsearUrlNotificacion('futbolgestor://n/club-a/partido/a%2Fb')).toBeNull();
    expect(parsearUrlNotificacion('futbolgestor://n/club-a/partido/%E0%A4%A')).toBeNull();
    expect(parsearUrlNotificacion('no es una url')).toBeNull();
  });

  it('urlNotificacion es la inversa (con caracteres codificados)', () => {
    const enlace = { clubUid: 'club a', ref: { tipo: 'equipo' as const, uid: 'eq/1' } };
    expect(urlNotificacion(enlace)).toBe('futbolgestor://n/club%20a/equipo/eq%2F1');
    expect(
      parsearUrlNotificacion(urlNotificacion({ ...enlace, ref: { tipo: 'equipo', uid: 'eq 1' } })),
    ).toEqual({ clubUid: 'club a', ref: { tipo: 'equipo', uid: 'eq 1' } });
  });
});

describe('datos del push', () => {
  const data = {
    url: 'futbolgestor://n/club-a/convocatoria/partido_p1',
    club_uid: 'club-a',
    tipo: 'convocatoria_publicada',
    ref_tipo: 'convocatoria',
    ref_uid: 'partido_p1',
    notificacion_uid: 'n-1',
    jugador_uid: 'p-ana',
  };

  it('lee los campos que envían las funciones', () => {
    expect(datosPush(data)).toEqual({
      clubUid: 'club-a',
      ref: { tipo: 'convocatoria', uid: 'partido_p1' },
      tipo: 'convocatoria_publicada',
      notificacionUid: 'n-1',
      jugadorUid: 'p-ana',
    });
  });

  it('sin campos sueltos usa la URL; sin nada, null', () => {
    expect(datosPush({ url: 'futbolgestor://n/club-a/partido/p1' })).toEqual({
      clubUid: 'club-a',
      ref: { tipo: 'partido', uid: 'p1' },
      tipo: null,
      notificacionUid: null,
      jugadorUid: null,
    });
    expect(datosPush({ club_uid: 'c', ref_tipo: 'raro', ref_uid: 'x' })).toBeNull();
    expect(datosPush(null)).toBeNull();
    expect(datosPush('texto')).toBeNull();
    expect(datosPush({ ...data, jugador_uid: 'a/b', notificacion_uid: 3 })).toMatchObject({
      jugadorUid: null,
      notificacionUid: null,
    });
  });

  it('«No puedo (motivo)»: lo escrito, como comentario con el motivo «Otro» (BL-21)', () => {
    expect(respuestaDeAccion('no_puedo_motivo', '  Tengo un examen  ')).toEqual({
      estado: 'rechazada',
      motivo: 'otro',
      comentario: 'Tengo un examen',
    });
    expect(respuestaDeAccion('no_puedo_motivo', 'x'.repeat(600))?.comentario).toHaveLength(500);
    // Sin texto, como «No puedo» (sin motivo); «Confirmar» descarta el texto.
    expect(respuestaDeAccion('no_puedo_motivo', '  ')).toEqual({ estado: 'rechazada' });
    expect(respuestaDeAccion('no_puedo')).toEqual({ estado: 'rechazada' });
    expect(respuestaDeAccion('confirmar', 'Voy')).toEqual({ estado: 'confirmada' });
    expect(respuestaDeAccion('expo.modules.notifications.actions.DEFAULT', 'x')).toBeNull();
  });

  it('acciones rápidas y convocatoria → evento', () => {
    expect(accionRespuesta('confirmar')).toBe('confirmada');
    expect(accionRespuesta('no_puedo')).toBe('rechazada');
    expect(accionRespuesta('no_puedo_motivo')).toBe('rechazada');
    expect(accionRespuesta('expo.modules.notifications.actions.DEFAULT')).toBeNull();
    expect(eventoDeConvocatoria('partido_p_1')).toEqual({ tipo: 'partido', uid: 'p_1' });
    expect(eventoDeConvocatoria('entrenamiento_e1')).toEqual({ tipo: 'entrenamiento', uid: 'e1' });
    expect(eventoDeConvocatoria('otro_x')).toBeNull();
    expect(eventoDeConvocatoria('partido_')).toBeNull();
    expect(eventoDeConvocatoria('singuion')).toBeNull();
  });

  it('idDispositivo deja un ID de documento válido', () => {
    expect(idDispositivo('ExponentPushToken[abc-DEF_1]')).toBe('ExponentPushToken_abc-DEF_1_');
    expect(idDispositivo('x'.repeat(300))).toHaveLength(200);
  });
});

describe('destino de cada notificación', () => {
  it('eventos y convocatorias abren el detalle del evento en el Calendario', () => {
    const detalle = { tab: 'calendario', screen: 'EventoDetalle' };
    expect(destinoNotificacion({ tipo: 'convocatoria', uid: 'partido_p1' }, 'familiar')).toEqual({
      ...detalle,
      params: { tipo: 'partido', uid: 'p1' },
    });
    expect(destinoNotificacion({ tipo: 'entrenamiento', uid: 'e1' }, 'entrenador')).toEqual({
      ...detalle,
      params: { tipo: 'entrenamiento', uid: 'e1' },
    });
    expect(destinoNotificacion({ tipo: 'convocatoria', uid: 'roto' }, 'jugador')).toEqual({
      tab: 'inicio',
    });
  });

  it('equipo, salud y solicitudes según el rol', () => {
    const equipo = { tipo: 'equipo' as const, uid: 'eq-1' };
    expect(destinoNotificacion(equipo, 'coordinador')).toEqual({
      tab: 'gestion',
      screen: 'EquipoDetalle',
      params: { equipoUid: 'eq-1' },
    });
    expect(destinoNotificacion(equipo, 'ayudante')).toEqual({
      tab: 'gestion',
      screen: 'FichaEquipo',
    });
    expect(destinoNotificacion(equipo, 'jugador')).toEqual({ tab: 'inicio' });

    const salud = { tipo: 'salud' as const, uid: 's1' };
    expect(destinoNotificacion(salud, 'entrenador')).toEqual({
      tab: 'gestion',
      screen: 'SaludDetalle',
      params: { saludId: 's1' },
    });
    expect(destinoNotificacion(salud, 'familiar')).toEqual({ tab: 'gestion', screen: 'MiSalud' });
    expect(destinoNotificacion(salud, 'ayudante')).toEqual({ tab: 'inicio' });

    const solicitud = { tipo: 'solicitud' as const, uid: 'u-9' };
    expect(destinoNotificacion(solicitud, 'coordinador')).toEqual({
      tab: 'gestion',
      screen: 'Solicitudes',
    });
    expect(destinoNotificacion(solicitud, null)).toEqual({ tab: 'inicio' });
    const documento = { tipo: 'documento_medico' as const, uid: 'd' };
    for (const rol of ['jugador', 'familiar', 'entrenador', 'coordinador'] as const) {
      expect(destinoNotificacion(documento, rol)).toEqual({
        tab: 'gestion',
        screen: 'Documentos',
        params: { documentoId: 'd' },
      });
    }
    expect(destinoNotificacion(documento, 'ayudante')).toEqual({ tab: 'inicio' });
    expect(destinoNotificacion(documento, null)).toEqual({ tab: 'inicio' });
  });

  it('cambia de rol solo si el activo no puede ver la entidad', () => {
    const solicitud = { tipo: 'solicitud' as const, uid: 'u-9' };
    expect(rolParaNotificacion(solicitud, ['entrenador', 'coordinador'], 'entrenador')).toBe(
      'coordinador',
    );
    expect(rolParaNotificacion(solicitud, ['entrenador'], 'entrenador')).toBe('entrenador');
    const salud = { tipo: 'salud' as const, uid: 's' };
    expect(rolParaNotificacion(salud, ['familiar', 'entrenador'], 'familiar')).toBe('entrenador');
    expect(rolParaNotificacion(salud, ['coordinador'], 'coordinador')).toBe('coordinador');
    const documento = { tipo: 'documento_medico' as const, uid: 'd' };
    expect(rolParaNotificacion(documento, ['ayudante', 'familiar'], 'ayudante')).toBe('familiar');
    expect(rolParaNotificacion(documento, ['entrenador', 'familiar'], 'entrenador')).toBe(
      'entrenador',
    );
    const partido = { tipo: 'partido' as const, uid: 'p' };
    expect(rolParaNotificacion(partido, ['jugador', 'coordinador'], 'jugador')).toBe('jugador');
  });
});

describe('textos de la bandeja', () => {
  const textos = {
    contraRival: (r: string) => `vs ${r}`,
    entrenamiento: 'Entrenamiento',
    salud: (t: string) => `[${t}]`,
    fecha: (ms: number) => `F${ms}`,
    dia: (ms: number) => `D${ms}`,
  };

  it('deriva evento, fecha y tipo de salud como las funciones', () => {
    expect(
      derivarParametros(
        { evento_tipo: 'partido', titulo: 'Rival', fecha_ms: 5, tipo_salud: 'lesion', x: 1 },
        textos,
      ),
    ).toEqual({
      evento_tipo: 'partido',
      titulo: 'Rival',
      fecha_ms: 5,
      tipo_salud: '[lesion]',
      x: 1,
      evento: 'vs Rival',
      fecha: 'F5',
    });
    expect(derivarParametros({ evento_tipo: 'entrenamiento' }, textos).evento).toBe(
      'Entrenamiento',
    );
    expect(derivarParametros({ tipo_salud: 'otra' }, textos)).toEqual({ tipo_salud: 'otra' });
    // Caducidad de un documento: solo el día.
    expect(derivarParametros({ dia_ms: 7, documento: 'Seguro' }, textos)).toEqual({
      dia_ms: 7,
      documento: 'Seguro',
      dia: 'D7',
    });
  });
});
