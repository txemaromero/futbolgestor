import { describe, expect, it } from 'vitest';

import type { Salud } from '../../models';
import {
  cambiosAlta,
  diasDeBaja,
  estadoSaludJugador,
  ordenarIncidencias,
  progresoActual,
  REPORTE_VACIO,
  saludAInput,
  saludNueva,
  serieProgreso,
  validarReporte,
  validarSalud,
  validarSeguimiento,
} from './salud';

const hoy = new Date(2026, 2, 10, 12);

const s = (uid: string, over: Partial<Salud> = {}): Salud => ({
  uid,
  creado_en: null,
  creado_por: 'u',
  actualizado_en: null,
  actualizado_por: 'u',
  eliminado_en: null,
  eliminado_por: null,
  jugador_uid: 'j1',
  equipo_uid: 'eq-1',
  tipo: 'lesion',
  zona: 'Tobillo',
  gravedad: 'moderada',
  fecha_inicio: new Date(2026, 2, 1),
  estado: 'activa',
  reportado_por: 'p-coach',
  revisada: true,
  ...over,
});

describe('reporte privado del jugador o familiar', () => {
  it('zona obligatoria salvo en enfermedades; límites de texto', () => {
    expect(validarReporte(REPORTE_VACIO)).toEqual({ zona: 'salud.errores.zona' });
    expect(validarReporte({ ...REPORTE_VACIO, tipo: 'enfermedad' })).toEqual({});
    expect(validarReporte({ ...REPORTE_VACIO, zona: 'rodilla_der' })).toEqual({});
    // Fuera de la lista solo con «Otra zona» y su texto (BL-15).
    expect(validarReporte({ ...REPORTE_VACIO, zona: 'Rodilla' })).toEqual({
      zona: 'salud.errores.zona',
    });
    expect(validarReporte({ ...REPORTE_VACIO, zona: 'otra', zona_otra: ' ' })).toEqual({
      zona_otra: 'salud.errores.zonaOtra',
    });
    expect(validarReporte({ ...REPORTE_VACIO, zona: 'otra', zona_otra: 'Dedo' })).toEqual({});
    expect(
      validarReporte({
        ...REPORTE_VACIO,
        zona: 'otra',
        zona_otra: 'x'.repeat(81),
        descripcion: 'x'.repeat(2001),
      }),
    ).toEqual({ zona_otra: 'validation.tooLong', descripcion: 'validation.tooLong' });
  });
});

describe('incidencia del staff', () => {
  it('jugador obligatorio, inicio no futuro y alta prevista posterior al inicio', () => {
    const nueva = { ...saludNueva(null, hoy), zona: 'rodilla_izq' };
    expect(validarSalud(nueva, hoy)).toEqual({ jugador_uid: 'validation.required' });
    expect(
      validarSalud(
        {
          ...nueva,
          jugador_uid: 'j1',
          fecha_inicio: new Date(2026, 2, 11),
          fecha_alta_prevista: new Date(2026, 2, 5),
        },
        hoy,
      ),
    ).toEqual({
      fecha_inicio: 'salud.errores.inicioFuturo',
      fecha_alta_prevista: 'salud.errores.altaAntesInicio',
    });
    expect(
      validarSalud(
        { ...nueva, jugador_uid: 'j1', fecha_alta_prevista: new Date(2026, 2, 20) },
        hoy,
      ),
    ).toEqual({});
  });

  it('de la entidad al formulario', () => {
    expect(saludAInput(s('a', { zona: 'tobillo_der' }))).toMatchObject({
      zona: 'tobillo_der',
      zona_otra: '',
    });
    // Lo escrito antes de la lista de zonas se edita como «Otra zona».
    expect(saludAInput(s('a'))).toMatchObject({ zona: 'otra', zona_otra: 'Tobillo' });
    expect(saludAInput(s('a', { descripcion: undefined, zona: undefined }))).toMatchObject({
      zona: '',
      zona_otra: '',
      descripcion: '',
      fecha_alta_prevista: null,
      estado: 'activa',
    });
  });
});

describe('seguimiento y progreso', () => {
  it('nota obligatoria y progreso entero 0–100', () => {
    expect(validarSeguimiento({ nota: ' ', progreso_pct: 50 })).toEqual({
      nota: 'validation.required',
    });
    expect(validarSeguimiento({ nota: 'Fisio', progreso_pct: 101 })).toEqual({
      progreso_pct: 'salud.errores.progreso',
    });
    expect(validarSeguimiento({ nota: 'Fisio', progreso_pct: 33.5 })).toEqual({
      progreso_pct: 'salud.errores.progreso',
    });
    expect(validarSeguimiento({ nota: 'x'.repeat(2001), progreso_pct: 0 })).toEqual({
      nota: 'validation.tooLong',
    });
    expect(validarSeguimiento({ nota: 'Fisio', progreso_pct: 40 })).toEqual({});
  });

  it('serie ordenada, progreso actual y días de baja', () => {
    const seg = [
      { fecha: new Date(2026, 2, 8), progreso_pct: 60 },
      { fecha: new Date(2026, 2, 3), progreso_pct: 20 },
    ];
    expect(serieProgreso(seg).map((p) => p.progreso)).toEqual([20, 60]);
    expect(progresoActual({ estado: 'en_recuperacion' }, seg)).toBe(60);
    expect(progresoActual({ estado: 'activa' }, [])).toBe(0);
    expect(progresoActual({ estado: 'alta' }, seg)).toBe(100);
    expect(diasDeBaja(s('a'), hoy)).toBe(9);
    expect(diasDeBaja(s('a', { fecha_alta: new Date(2026, 2, 4) }), hoy)).toBe(3);
    expect(cambiosAlta(hoy)).toEqual({ estado: 'alta', fecha_alta: hoy });
  });
});

describe('listas y estado del jugador', () => {
  it('sin revisar primero, luego activas, en recuperación y altas', () => {
    const lista = [
      s('alta', { estado: 'alta' }),
      s('rec', { estado: 'en_recuperacion' }),
      s('vieja', { fecha_inicio: new Date(2026, 1, 1) }),
      s('nueva'),
      s('borrador', { revisada: false, estado: 'activa' }),
      s('borrada', { eliminado_en: new Date() }),
    ];
    expect(ordenarIncidencias(lista).map((x) => x.uid)).toEqual([
      'borrador',
      'nueva',
      'vieja',
      'rec',
      'alta',
    ]);
  });

  it('lo más grave abierto marca al jugador (🔴 lesión)', () => {
    expect(estadoSaludJugador([s('a')], 'j1')).toBe('lesion');
    expect(
      estadoSaludJugador([s('a', { tipo: 'enfermedad' }), s('b', { tipo: 'molestia' })], 'j1'),
    ).toBe('enfermedad');
    expect(estadoSaludJugador([s('a', { tipo: 'molestia' })], 'j1')).toBe('molestia');
    expect(estadoSaludJugador([s('a', { estado: 'en_recuperacion' })], 'j1')).toBe('recuperacion');
    expect(
      estadoSaludJugador([s('a', { estado: 'alta' }), s('b', { jugador_uid: 'j2' })], 'j1'),
    ).toBe('ok');
  });
});
