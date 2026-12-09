import { describe, expect, it } from 'vitest';

import type { Entrenamiento } from '../../models';
import {
  algunoFueraDeTemporada,
  aplicarCambios,
  cambiosDeEdicion,
  hayCambios,
  resumenCancelacionSerie,
  siguientesDeSerie,
} from './serie';
import { entrenamientoAInput, hora } from './validacion';

/** Martes 10 de marzo de 2026 (y sus semanas), de 18:00 a 19:30. */
const dia = (d: number, h = 18, m = 0) => new Date(2026, 2, d, h, m);

type E = Pick<
  Entrenamiento,
  | 'uid'
  | 'fecha_inicio'
  | 'fecha_fin'
  | 'estado'
  | 'serie_uid'
  | 'lugar'
  | 'recurso_uids'
  | 'titulo'
  | 'descripcion'
  | 'objetivos'
  | 'equipo_uid'
> & { eliminado_en: Date | null };

const ent = (uid: string, d: number, extra: Partial<E> = {}): E => ({
  uid,
  equipo_uid: 'eq-1',
  fecha_inicio: dia(d),
  fecha_fin: dia(d, 19, 30),
  estado: 'programado',
  serie_uid: 's1',
  lugar: 'Campo 1',
  recurso_uids: ['c1'],
  titulo: 'Técnica',
  eliminado_en: null,
  ...extra,
});

const input = (e: E) => entrenamientoAInput(e as unknown as Entrenamiento);

describe('siguientesDeSerie', () => {
  const serie = [
    ent('s1-003', 24),
    ent('s1', 10),
    ent('s1-002', 17),
    ent('s1-004', 31, { estado: 'cancelado' }),
    ent('s1-005', 7 + 31, { eliminado_en: dia(1) }),
    ent('otra', 20, { serie_uid: 's2' }),
    ent('s1-006', 14 + 31),
  ];

  it('el propio primero y después los programados de la serie que empiezan más tarde', () => {
    const desde = serie[2] as E;
    expect(siguientesDeSerie(serie, desde).map((e) => e.uid)).toEqual([
      's1-002',
      's1-003',
      's1-006',
    ]);
  });

  it('usa el propio tal como llega (no la copia de la lista)', () => {
    const fresco = ent('s1-002', 17, { lugar: 'Campo 3' });
    expect(siguientesDeSerie(serie, fresco)[0]).toBe(fresco);
  });

  it('sin serie, solo él', () => {
    const suelto = ent('e9', 17, { serie_uid: undefined });
    expect(siguientesDeSerie(serie, suelto)).toEqual([suelto]);
  });
});

describe('cambiosDeEdicion', () => {
  const antes = input(ent('s1', 10, { descripcion: 'Rondos' }));

  it('sin tocar nada no hay cambios', () => {
    const c = cambiosDeEdicion(antes, { ...antes, lugar: ' Campo 1 ', recurso_uids: ['c1'] });
    expect(c).toEqual({ dias: 0, horario: null });
    expect(hayCambios(c)).toBe(false);
  });

  it('día, horario, lugar, recursos y textos (vaciar = null)', () => {
    const c = cambiosDeEdicion(antes, {
      ...antes,
      dia: new Date(2026, 2, 11, 12),
      hora_inicio: hora(17, 30),
      lugar: 'Campo 2 ',
      recurso_uids: ['c2', 'c1'],
      titulo: 'Táctica',
      descripcion: '  ',
      objetivos: 'Presión',
    });
    expect(c).toEqual({
      dias: 1,
      horario: { inicio: hora(17, 30), fin: antes.hora_fin },
      lugar: 'Campo 2',
      recurso_uids: ['c2', 'c1'],
      titulo: 'Táctica',
      descripcion: null,
      objetivos: 'Presión',
    });
    expect(hayCambios(c)).toBe(true);
  });

  it('los mismos recursos en otro orden no son un cambio', () => {
    const dos = { ...antes, recurso_uids: ['c1', 'c2'] };
    expect(cambiosDeEdicion(dos, { ...dos, recurso_uids: ['c2', 'c1'] })).toEqual({
      dias: 0,
      horario: null,
    });
  });

  it('mover el día a través del cambio de hora cuenta días enteros', () => {
    // 28 de marzo → 4 de abril de 2026 (el 29 de marzo cambia la hora en Europa).
    const a = input(ent('x', 28));
    expect(cambiosDeEdicion(a, { ...a, dia: new Date(2026, 3, 4, 12) }).dias).toBe(7);
  });
});

describe('aplicarCambios', () => {
  const siguiente = ent('s1-002', 17, {
    fecha_inicio: dia(17, 19),
    fecha_fin: dia(17, 20),
    titulo: 'Porteros',
    descripcion: 'Solo porteros',
  });

  it('mueve los mismos días y conserva su propia hora si el horario no cambia', () => {
    const r = aplicarCambios(siguiente, { dias: 2, horario: null });
    expect(r.intervalo).toEqual({ inicio: dia(19, 19), fin: dia(19, 20) });
    expect(r.datos).toEqual({
      lugar: 'Campo 1',
      recurso_uids: ['c1'],
      titulo: 'Porteros',
      descripcion: 'Solo porteros',
      objetivos: undefined,
    });
  });

  it('con horario nuevo, ese horario en su día', () => {
    const r = aplicarCambios(siguiente, {
      dias: 0,
      horario: { inicio: hora(17, 30), fin: hora(19) },
    });
    expect(r.intervalo).toEqual({ inicio: dia(17, 17, 30), fin: dia(17, 19) });
  });

  it('solo toma los campos que cambiaron; vaciar quita el texto', () => {
    const r = aplicarCambios(siguiente, {
      dias: 0,
      horario: null,
      lugar: 'Pabellón',
      recurso_uids: [],
      descripcion: null,
      objetivos: 'Salidas',
    });
    expect(r.datos).toEqual({
      lugar: 'Pabellón',
      recurso_uids: [],
      titulo: 'Porteros',
      descripcion: undefined,
      objetivos: 'Salidas',
    });
  });

  it('al editado le deja exactamente lo del formulario', () => {
    const editado = ent('s1', 10, { descripcion: 'Rondos' });
    const antes = input(editado);
    const despues = {
      ...antes,
      dia: new Date(2026, 2, 12, 12),
      hora_fin: hora(20),
      titulo: '',
    };
    const r = aplicarCambios(editado, cambiosDeEdicion(antes, despues));
    expect(r.intervalo).toEqual({ inicio: dia(12), fin: dia(12, 20) });
    expect(r.datos.titulo).toBeUndefined();
    expect(r.datos.descripcion).toBe('Rondos');
  });

  it('mantiene la hora local al cruzar el cambio de hora', () => {
    const r = aplicarCambios(ent('x', 28), { dias: 7, horario: null });
    expect(r.intervalo.inicio).toEqual(new Date(2026, 3, 4, 18));
    expect(r.intervalo.inicio.getHours()).toBe(18);
  });
});

describe('temporada y auditoría', () => {
  const temporada = { fecha_inicio: new Date(2025, 7, 1), fecha_fin: new Date(2026, 5, 30) };

  it('detecta si alguno se sale de la temporada (el último día cuenta)', () => {
    const dentro = { inicio: new Date(2026, 5, 30, 18), fin: new Date(2026, 5, 30, 19) };
    const fuera = { inicio: new Date(2026, 6, 1, 18), fin: new Date(2026, 6, 1, 19) };
    expect(algunoFueraDeTemporada([dentro], temporada)).toBe(false);
    expect(algunoFueraDeTemporada([dentro, fuera], temporada)).toBe(true);
  });

  it('resumen de una cancelación: del primero al último, cuántos y el motivo', () => {
    const eventos = [
      { fecha_inicio: dia(17) },
      { fecha_inicio: dia(10) },
      { fecha_inicio: dia(24) },
    ];
    expect(resumenCancelacionSerie('Infantil A · Técnica', eventos, ' Fin de temporada ')).toBe(
      'Infantil A · Técnica · 2026-03-10 18:00 → 2026-03-24 18:00 (3) · Fin de temporada',
    );
  });
});
