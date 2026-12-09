import { Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';

import { CATALOGO, preferenciaActiva, urlNotificacion } from '../src/lib/catalogo';
import { zonaDelClub } from '../src/lib/config';
import {
  cambioEvento,
  cambiosConvocatoria,
  cambiosPartido,
  cambiosPlantilla,
  cancelacionSerie,
  convocados,
  golDe,
  ms,
  respuestaNueva,
} from '../src/lib/detectores';
import { hayLesionActiva, jugadoresAfectados } from '../src/lib/disponibilidad';
import {
  derivar,
  idiomaDe,
  idiomaDelPush,
  idiomaElegido,
  interpolar,
  renderizar,
  texto,
} from '../src/lib/render';
import { ficherosHuerfanos, rutaDocumento } from '../src/lib/huerfanos';
import { ErrorAccion, validarDatos } from '../src/notifications/acciones';
import { idSeguro } from '../src/notifications/notificar';
import { tokenInvalido } from '../src/notifications/push';
import { finEvento, ventana } from '../src/scheduled/recordatorios';

const T = (iso: string) => Timestamp.fromDate(new Date(iso));

describe('detectores · convocatoria', () => {
  const base = { estado: 'publicada', titulo: 'Liga', jugadores_uids: ['a', 'b'] };

  it('convocados une internos y externos sin repetir', () => {
    expect(convocados({ jugadores_uids: ['a', 'b'], jugadores_externos_uids: ['b', 'x'] })).toEqual(
      ['a', 'b', 'x'],
    );
  });

  it('publicar avisa a todos los convocados', () => {
    expect(cambiosConvocatoria({ ...base, estado: 'borrador' }, base)).toEqual({
      publicada: ['a', 'b'],
      editada: [],
      cancelada: [],
    });
    expect(cambiosConvocatoria(undefined, base).publicada).toEqual(['a', 'b']);
  });

  it('editar el texto avisa a los que siguen; añadidos y quitados reciben nueva y cancelada', () => {
    const despues = { ...base, titulo: 'Liga J3', jugadores_uids: ['b', 'c'] };
    expect(cambiosConvocatoria(base, despues)).toEqual({
      publicada: ['c'],
      editada: ['b'],
      cancelada: ['a'],
    });
  });

  it('el cierre de respuestas cuenta como edición; los fallidos no', () => {
    const cierre = { ...base, cierre_respuestas_en: T('2026-12-05T10:00:00Z') };
    expect(cambiosConvocatoria(base, cierre).editada).toEqual(['a', 'b']);
    const fallidos = { ...base, notificacion_fallida_uids: ['a'] };
    expect(cambiosConvocatoria(base, fallidos)).toEqual({
      publicada: [],
      editada: [],
      cancelada: [],
    });
  });

  it('cancelar avisa solo si estaba publicada o cerrada', () => {
    const cancelada = { ...base, estado: 'cancelada' };
    expect(cambiosConvocatoria(base, cancelada).cancelada).toEqual(['a', 'b']);
    expect(cambiosConvocatoria({ ...base, estado: 'cerrada' }, cancelada).cancelada).toHaveLength(
      2,
    );
    expect(cambiosConvocatoria({ ...base, estado: 'borrador' }, cancelada).cancelada).toEqual([]);
  });

  it('borradores y convocatorias borradas no avisan', () => {
    expect(cambiosConvocatoria(undefined, { ...base, estado: 'borrador' }).publicada).toEqual([]);
    expect(cambiosConvocatoria(base, undefined).publicada).toEqual([]);
  });

  it('respuestaNueva: solo cambios de estado del jugador o la familia', () => {
    const r = { estado: 'confirmada', respondido_por: 'p1' };
    expect(respuestaNueva(undefined, r)).toBe('confirmada');
    expect(respuestaNueva({ estado: 'pendiente' }, { ...r, estado: 'rechazada' })).toBe(
      'rechazada',
    );
    expect(respuestaNueva(r, { ...r, motivo: 'x' })).toBeNull();
    expect(respuestaNueva(undefined, { estado: 'confirmada' })).toBeNull();
    expect(respuestaNueva(undefined, { estado: 'pendiente', respondido_por: 'p1' })).toBeNull();
  });
});

describe('detectores · eventos, partido y plantilla', () => {
  it('cambioEvento: cancelación y avance de cambio_importante_en', () => {
    const e = { estado: 'programado', cambio_importante_en: null };
    expect(cambioEvento(e, { ...e, estado: 'cancelado' })).toBe('cancelado');
    expect(cambioEvento({ ...e, estado: 'cancelado' }, { ...e, estado: 'cancelado' })).toBeNull();
    expect(cambioEvento(e, { ...e, cambio_importante_en: T('2026-12-03T10:00:00Z') })).toBe(
      'cambio',
    );
    const con = { ...e, cambio_importante_en: T('2026-12-03T10:00:00Z') };
    expect(cambioEvento(con, { ...con, notas: 'x' })).toBeNull();
    expect(cambioEvento(e, { ...e, eliminado_en: T('2026-12-03T10:00:00Z') })).toBeNull();
    expect(cambioEvento(undefined, e)).toBeNull();
  });

  it('disponibilidad (BL-14): lesión activa = tipo lesión, sin alta y no borrada', () => {
    const lesion = { tipo: 'lesion', estado: 'activa', eliminado_en: null };
    expect(hayLesionActiva([lesion])).toBe(true);
    expect(hayLesionActiva([{ ...lesion, estado: 'en_recuperacion' }])).toBe(true);
    expect(hayLesionActiva([{ ...lesion, estado: 'alta' }])).toBe(false);
    expect(hayLesionActiva([{ ...lesion, tipo: 'molestia' }])).toBe(false);
    expect(hayLesionActiva([{ ...lesion, tipo: 'enfermedad' }])).toBe(false);
    expect(hayLesionActiva([{ ...lesion, eliminado_en: T('2026-12-03T10:00:00Z') }])).toBe(false);
    expect(hayLesionActiva([{ ...lesion, estado: 'alta' }, lesion])).toBe(true);
    expect(hayLesionActiva([])).toBe(false);
    expect(jugadoresAfectados({ jugador_uid: 'a' }, { jugador_uid: 'a' })).toEqual(['a']);
    expect(jugadoresAfectados(undefined, { jugador_uid: 'b' })).toEqual(['b']);
    expect(jugadoresAfectados({ jugador_uid: 'a' }, undefined)).toEqual(['a']);
    expect(jugadoresAfectados({ jugador_uid: '' }, {})).toEqual([]);
  });

  it('cancelacionSerie: la marca de los cancelados juntos, o nada si no es válida (BL-11)', () => {
    const desde = T('2026-12-08T17:00:00Z');
    const marca = { desde_uid: 'e1', desde, total: 3 };
    expect(cancelacionSerie({ cancelacion_serie: marca })).toEqual({
      desde_uid: 'e1',
      desde_ms: desde.toMillis(),
      total: 3,
    });
    for (const malo of [
      undefined,
      null,
      'e1',
      { ...marca, total: 1 },
      { ...marca, desde_uid: '' },
      { ...marca, desde: 'ayer' },
    ]) {
      expect(cancelacionSerie({ cancelacion_serie: malo })).toBeNull();
    }
    expect(cancelacionSerie(undefined)).toBeNull();
  });

  it('zona horaria del club (BL-20): la suya si es de la lista; si no, la peninsular', () => {
    expect(zonaDelClub({ configuracion: { zona_horaria: 'Atlantic/Canary' } })).toBe(
      'Atlantic/Canary',
    );
    for (const club of [
      undefined,
      {},
      { configuracion: {} },
      { configuracion: { zona_horaria: 'America/Lima' } },
    ]) {
      expect(zonaDelClub(club)).toBe('Europe/Madrid');
    }
    // Un entrenamiento a las 18:00 peninsulares son las 17:00 en Canarias.
    const params = {
      evento_tipo: 'entrenamiento',
      titulo: '',
      fecha_ms: Date.UTC(2026, 11, 8, 17),
    };
    expect(renderizar('es', 'push.evento_cancelado.cuerpo', params)).toMatch(/18:00/);
    expect(renderizar('es', 'push.evento_cancelado.cuerpo', params, 'Atlantic/Canary')).toMatch(
      /17:00/,
    );
  });

  it('el aviso de una serie cancelada, en los dos idiomas', () => {
    const params = {
      evento_tipo: 'entrenamiento',
      titulo: '',
      fecha_ms: Date.UTC(2026, 11, 8, 17),
      total: 4,
    };
    expect(renderizar('es', 'push.evento_cancelado.tituloSerie', params)).toBe(
      'Entrenamientos cancelados',
    );
    expect(renderizar('es', 'push.evento_cancelado.serie', params)).toMatch(
      /^Entrenamiento: 4 sesiones canceladas desde el 8 dic 2026, 18:00\.$/,
    );
    expect(renderizar('en', 'push.evento_cancelado.serie', params)).toMatch(
      /^Training: 4 sessions cancelled from 8 Dec 2026, 18:00\.$/,
    );
  });

  it('cambiosPartido: inicio y cierre del acta', () => {
    const p = { estado: 'programado', acta_cerrada: false };
    expect(cambiosPartido(p, { ...p, estado: 'en_curso' })).toEqual({ inicio: true, acta: false });
    expect(cambiosPartido({ ...p, estado: 'finalizado' }, { ...p, acta_cerrada: true })).toEqual({
      inicio: false,
      acta: true,
    });
    expect(cambiosPartido({ ...p, estado: 'descanso' }, { ...p, estado: 'en_curso' }).inicio).toBe(
      false,
    );
  });

  it('golDe distingue goles a favor, en contra, en propia y anulados', () => {
    expect(golDe({ tipo: 'gol', equipo: 'propio' })).toBe('propio');
    expect(golDe({ tipo: 'gol', equipo: 'rival' })).toBe('rival');
    expect(golDe({ tipo: 'gol_propia', equipo: 'rival' })).toBe('propio');
    expect(golDe({ tipo: 'gol_propia', equipo: 'propio' })).toBe('rival');
    expect(golDe({ tipo: 'gol', equipo: 'propio', anulada: true })).toBeNull();
    expect(golDe({ tipo: 'tarjeta_amarilla', equipo: 'propio' })).toBeNull();
  });

  it('cambiosPlantilla calcula altas y bajas', () => {
    expect(
      cambiosPlantilla({ jugadores_uids: ['a', 'b'] }, { jugadores_uids: ['b', 'c'] }),
    ).toEqual({ altas: ['c'], bajas: ['a'] });
    expect(cambiosPlantilla(undefined, { jugadores_uids: ['a'] })).toEqual({
      altas: [],
      bajas: [],
    });
  });

  it('ms acepta Timestamp, Date y nada más', () => {
    expect(ms(T('2026-01-01T00:00:00Z'))).toBe(Date.UTC(2026, 0, 1));
    expect(ms(new Date(5))).toBe(5);
    expect(ms('2026-01-01')).toBeNull();
  });
});

describe('render', () => {
  const fecha = Date.UTC(2026, 11, 5, 17, 30); // 18:30 en Madrid

  it('elige idioma (es por defecto) e interpola', () => {
    expect(idiomaDe('en')).toBe('en');
    expect(idiomaDe('fr')).toBe('es');
    expect(interpolar('{a} y {b}', { a: 1 })).toBe('1 y {b}');
    expect(texto('es', 'push.gol.propio')).toBe('¡Gol! {marcador}');
    expect(texto('es', 'push.noexiste.x')).toBeNull();
    expect(texto('es', 'otro.gol.propio')).toBeNull();
  });

  it('idioma del push: el del perfil; si sigue al dispositivo, el del móvil (BL-27)', () => {
    expect(idiomaElegido('en')).toBe('en');
    expect(idiomaElegido('es')).toBe('es');
    expect(idiomaElegido(null)).toBeNull();
    expect(idiomaElegido('fr')).toBeNull();
    // El perfil manda aunque el móvil esté en otro idioma.
    expect(idiomaDelPush('es', 'en')).toBe('es');
    expect(idiomaDelPush('en', 'es')).toBe('en');
    // «Idioma del dispositivo»: el que guardó la app con el token.
    expect(idiomaDelPush(null, 'en')).toBe('en');
    expect(idiomaDelPush(undefined, 'en')).toBe('en');
    expect(idiomaDelPush(null, 'es')).toBe('es');
    // Sin dato del móvil (o uno raro): español.
    expect(idiomaDelPush(null, undefined)).toBe('es');
    expect(idiomaDelPush(null, 'fr')).toBe('es');
  });

  it('deriva evento, fecha (zona del club) y tipo de salud', () => {
    const es = derivar(
      { evento_tipo: 'partido', titulo: 'CD Rival', fecha_ms: fecha, tipo_salud: 'lesion' },
      'es',
    );
    expect(es.evento).toBe('vs CD Rival');
    expect(String(es.fecha)).toContain('18:30');
    expect(es.tipo_salud).toBe('lesión');
    expect(derivar({ evento_tipo: 'entrenamiento', titulo: '' }, 'en').evento).toBe('Training');
  });

  it('deriva el día de una caducidad, sin hora y en la zona del club', () => {
    // 31-dic 23:30 UTC ya es 1 de enero en Madrid.
    const dia = Date.UTC(2026, 11, 31, 23, 30);
    expect(derivar({ dia_ms: dia }, 'es').dia).toBe('1 ene 2027');
    expect(derivar({ dia_ms: dia }, 'en').dia).toBe('1 Jan 2027');
    expect(
      renderizar('es', 'push.documento_caduca.cuerpo', { documento: 'Seguro', dia_ms: dia }),
    ).toBe('«Seguro» caduca el 1 ene 2027.');
  });

  it('pinta título y cuerpo en el idioma del destinatario', () => {
    const params = {
      jugador: 'Ana Pérez',
      evento_tipo: 'partido',
      titulo: 'Rival',
      fecha_ms: fecha,
    };
    expect(renderizar('es', 'push.convocatoria_publicada.titulo', params)).toBe(
      'Nueva convocatoria · Ana Pérez',
    );
    expect(renderizar('en', 'push.convocatoria_publicada.cuerpo', params)).toMatch(/^vs Rival, /);
    expect(renderizar('es', 'push.desconocida', {})).toBe('push.desconocida');
  });
});

describe('catálogo, IDs y validación', () => {
  it('preferencias: las que faltan cuentan como activas; null siempre se envía', () => {
    expect(preferenciaActiva(undefined, 'partidos')).toBe(true);
    expect(preferenciaActiva({ partidos: false }, 'partidos')).toBe(false);
    expect(preferenciaActiva({ partidos: false }, null)).toBe(true);
    expect(CATALOGO.cambio_evento.prioridad).toBe('alta');
    expect(CATALOGO.convocatoria_publicada.acciones).toBe(true);
  });

  it('url de la notificación', () => {
    expect(urlNotificacion('club 1', { tipo: 'partido', uid: 'p/1' })).toBe(
      'futbolgestor://n/club%201/partido/p%2F1',
    );
  });

  it('idSeguro deja solo caracteres válidos y limita la longitud', () => {
    expect(idSeguro('gol', 'p.1', 'a/b c')).toBe('gol_p-1_a-b-c');
    expect(idSeguro('x'.repeat(500))).toHaveLength(400);
  });

  it('validarDatos de la acción rápida', () => {
    const ok = {
      clubUid: 'c',
      convocatoriaUid: 'partido_p',
      jugadorUid: 'j',
      estado: 'confirmada',
    };
    expect(validarDatos(ok)).toEqual(ok);
    for (const malo of [
      null,
      { ...ok, estado: 'pendiente' },
      { ...ok, clubUid: 'a/b' },
      {},
      { ...ok, estado: 'rechazada', comentario: 7 },
    ]) {
      expect(() => validarDatos(malo)).toThrow(ErrorAccion);
    }
    // «No puedo (motivo)» (BL-21): lo escrito, recortado; vacío o con «Confirmar», sin él.
    const no = { ...ok, estado: 'rechazada' };
    expect(validarDatos({ ...no, comentario: '  Examen  ' })).toEqual({
      ...no,
      comentario: 'Examen',
    });
    expect(validarDatos({ ...no, comentario: 'x'.repeat(600) }).comentario).toHaveLength(500);
    expect(validarDatos({ ...no, comentario: '   ' })).toEqual(no);
    expect(validarDatos({ ...no, comentario: null })).toEqual(no);
    expect(validarDatos({ ...ok, comentario: 'Voy' })).toEqual(ok);
  });

  it('tokenInvalido solo con DeviceNotRegistered', () => {
    expect(
      tokenInvalido({ status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } }),
    ).toBe(true);
    expect(
      tokenInvalido({ status: 'error', message: 'x', details: { error: 'MessageTooBig' } }),
    ).toBe(false);
    expect(tokenInvalido({ status: 'ok', id: '1' })).toBe(false);
  });
});

describe('recordatorios · ventanas', () => {
  it('ventana (desde, hasta] de 60 minutos desplazada', () => {
    const ahora = new Date('2026-12-03T10:00:00Z');
    const v = ventana(ahora, 24 * 60);
    expect(v.hasta.toISOString()).toBe('2026-12-04T10:00:00.000Z');
    expect(v.desde.toISOString()).toBe('2026-12-04T09:00:00.000Z');
  });

  it('finEvento: fin del entrenamiento o inicio del partido más su duración', () => {
    expect(finEvento('entrenamiento', { fecha_fin: T('2026-12-03T20:00:00Z') })).toBe(
      Date.parse('2026-12-03T20:00:00Z'),
    );
    expect(
      finEvento('partido', {
        fecha_inicio: T('2026-12-03T10:00:00Z'),
        configuracion: { partes: 2, minutos_por_parte: 30 },
      }),
    ).toBe(Date.parse('2026-12-03T11:30:00Z'));
    expect(finEvento('partido', {})).toBeNull();
  });
});

describe('ficheros huérfanos de documentos médicos (ADR-0069)', () => {
  const H = 3_600_000;
  const ahora = Date.UTC(2026, 11, 6, 3, 30);
  const f = (ruta: string, horas: number) => ({ ruta, creadoMs: ahora - horas * H });

  it('reconoce solo las rutas de documentos médicos', () => {
    expect(rutaDocumento('clubs/c1/medico/p1/d1')).toEqual({
      club: 'c1',
      jugador: 'p1',
      documento: 'd1',
    });
    expect(rutaDocumento('clubs/c1/logo.png')).toBeNull();
    expect(rutaDocumento('clubs/c1/medico/p1/d1/extra')).toBeNull();
  });

  it('borra los de más de 24 h sin metadatos o con borrado lógico; conserva el resto', () => {
    const ficheros = [
      f('clubs/c1/medico/p1/vigente', 48),
      f('clubs/c1/medico/p1/sin-metadatos', 25),
      f('clubs/c1/medico/p1/subiendo', 2),
      f('clubs/c1/medico/p1/eliminado', 30),
      f('clubs/c1/personas/p1/avatar.jpg', 100),
    ];
    const metadatos = new Map([
      ['vigente', 'vigente' as const],
      ['eliminado', 'eliminado' as const],
    ]);
    expect(ficherosHuerfanos(ficheros, metadatos, ahora, 24 * H)).toEqual([
      'clubs/c1/medico/p1/sin-metadatos',
      'clubs/c1/medico/p1/eliminado',
    ]);
    // Justo en el límite de la gracia todavía se conserva.
    expect(ficherosHuerfanos([f('clubs/c1/medico/p1/x', 24)], new Map(), ahora, 24 * H)).toEqual(
      [],
    );
  });
});
