import { describe, expect, it } from 'vitest';

import type { Entrenamiento, Partido } from '../../models';
import {
  cambiaFechaHoraOLugar,
  concentracionDe,
  configuracionPorDefecto,
  conHora,
  enteroDeTexto,
  entrenamientoAInput,
  entrenamientoNuevo,
  esCambioImportante,
  fechaAuditoria,
  hastaPorDefecto,
  hora,
  intervaloDeEntrenamiento,
  intervaloDePartido,
  partidoAInput,
  partidoNuevo,
  repeticionDe,
  resumenCambio,
  validarEntrenamiento,
  validarMotivoCancelacion,
  validarPartido,
  type EntrenamientoInput,
  type PartidoInput,
} from './validacion';

const temporada = { fecha_inicio: new Date(2025, 7, 1), fecha_fin: new Date(2026, 5, 30) };
const dia = new Date(2026, 2, 10, 12);

const entreno = (over: Partial<EntrenamientoInput> = {}): EntrenamientoInput => ({
  ...entrenamientoNuevo(dia, 'eq-a'),
  lugar: 'Campo 1',
  ...over,
});

const partido = (over: Partial<PartidoInput> = {}): PartidoInput => ({
  ...partidoNuevo(dia, 'eq-a', 'F7'),
  rival: 'CD Rival',
  lugar: 'Campo 2',
  ...over,
});

describe('entrenamientos', () => {
  it('valores por defecto: 18:00–19:30 y repetición en el mismo día de la semana', () => {
    const input = entrenamientoNuevo(dia, null);
    expect(intervaloDeEntrenamiento(input)).toEqual({
      inicio: new Date(2026, 2, 10, 18),
      fin: new Date(2026, 2, 10, 19, 30),
    });
    expect(input.dias_repeticion).toEqual([1]);
    expect(validarEntrenamiento(input, temporada)).toEqual({
      equipo_uid: 'validation.required',
      lugar: 'validation.required',
    });
  });

  it('un entrenamiento correcto no tiene errores', () => {
    expect(validarEntrenamiento(entreno(), temporada)).toEqual({});
    expect(validarEntrenamiento(entreno(), null)).toEqual({});
  });

  it('fin posterior al inicio y duración máxima de 8 h', () => {
    expect(validarEntrenamiento(entreno({ hora_fin: hora(18) }), temporada).hora_fin).toBe(
      'eventos.errores.finAntesInicio',
    );
    expect(validarEntrenamiento(entreno({ hora_fin: hora(17) }), temporada).hora_fin).toBe(
      'eventos.errores.finAntesInicio',
    );
    expect(
      validarEntrenamiento(entreno({ hora_inicio: hora(8), hora_fin: hora(16, 1) }), temporada)
        .hora_fin,
    ).toBe('eventos.errores.duracion');
  });

  it('fecha dentro de la temporada', () => {
    expect(validarEntrenamiento(entreno({ dia: new Date(2026, 6, 1) }), temporada).dia).toBe(
      'eventos.errores.fueraTemporada',
    );
    expect(validarEntrenamiento(entreno({ dia: new Date(2026, 5, 30, 12) }), temporada)).toEqual(
      {},
    );
  });

  it('longitudes máximas', () => {
    const largo = (n: number) => 'x'.repeat(n);
    expect(
      validarEntrenamiento(
        entreno({
          lugar: largo(201),
          titulo: largo(121),
          descripcion: largo(2001),
          objetivos: largo(2001),
          recurso_uids: Array.from({ length: 21 }, (_, i) => `r${i}`),
        }),
        temporada,
      ),
    ).toEqual({
      lugar: 'validation.tooLong',
      titulo: 'validation.tooLong',
      descripcion: 'validation.tooLong',
      objetivos: 'validation.tooLong',
      recurso_uids: 'validation.tooLong',
    });
  });

  it('repetición: días, «hasta» y máximo de eventos', () => {
    const con = (over: Partial<EntrenamientoInput>) =>
      validarEntrenamiento(entreno({ repetir: true, ...over }), temporada);
    expect(con({ dias_repeticion: [], repetir_hasta: null })).toEqual({
      dias_repeticion: 'eventos.errores.diasRepeticion',
      repetir_hasta: 'validation.required',
    });
    expect(con({ repetir_hasta: new Date(2026, 2, 9) }).repetir_hasta).toBe(
      'eventos.errores.hastaAntesInicio',
    );
    expect(con({ repetir_hasta: new Date(2026, 6, 9) }).repetir_hasta).toBe(
      'eventos.errores.fueraTemporada',
    );
    expect(
      con({
        dia: new Date(2025, 8, 1, 12),
        dias_repeticion: [0, 1, 2, 3, 4, 5, 6],
        repetir_hasta: new Date(2026, 5, 30),
      }).repetir_hasta,
    ).toBe('eventos.errores.demasiadasRepeticiones');
    expect(con({ repetir_hasta: new Date(2026, 3, 30) })).toEqual({});
  });

  it('repeticionDe solo con repetir y «hasta»', () => {
    expect(repeticionDe(entreno())).toBeNull();
    expect(repeticionDe(entreno({ repetir: true }))).toBeNull();
    expect(repeticionDe(entreno({ repetir: true, repetir_hasta: dia }))).toEqual({
      dias: [1],
      hasta: dia,
    });
  });

  it('de la entidad al formulario', () => {
    const e = {
      uid: 'e1',
      equipo_uid: 'eq-a',
      temporada_uid: 't',
      fecha_inicio: new Date(2026, 2, 12, 17, 30),
      fecha_fin: new Date(2026, 2, 12, 19),
      lugar: 'Campo 1',
      recurso_uids: ['c1'],
      titulo: 'Táctica',
      estado: 'programado',
    } as Entrenamiento;
    const input = entrenamientoAInput(e);
    expect(input).toMatchObject({ titulo: 'Táctica', descripcion: '', dias_repeticion: [3] });
    expect(intervaloDeEntrenamiento(input)).toEqual({ inicio: e.fecha_inicio, fin: e.fecha_fin });
  });

  it('«hasta» por defecto: 4 semanas o el fin de temporada', () => {
    expect(hastaPorDefecto(dia, temporada)).toEqual(new Date(2026, 3, 6, 12));
    expect(hastaPorDefecto(new Date(2026, 5, 20), temporada)).toEqual(new Date(2026, 5, 30, 12));
    expect(hastaPorDefecto(dia, null)).toEqual(new Date(2026, 3, 6, 12));
  });
});

describe('partidos', () => {
  it('configuración por defecto según la modalidad (F11 2×45, F8 2×30, F7 2×25, FS 2×20)', () => {
    expect(configuracionPorDefecto('F11')).toEqual({ partes: 2, minutos_por_parte: 45 });
    expect(configuracionPorDefecto('F8')).toEqual({ partes: 2, minutos_por_parte: 30 });
    expect(configuracionPorDefecto('F7')).toEqual({ partes: 2, minutos_por_parte: 25 });
    expect(configuracionPorDefecto('FS')).toEqual({ partes: 2, minutos_por_parte: 20 });
    expect(configuracionPorDefecto(null)).toEqual({ partes: 2, minutos_por_parte: 45 });
    expect(partidoNuevo(dia, null, 'F8')).toMatchObject({ partes: '2', minutos_por_parte: '30' });
  });

  it('un partido correcto no tiene errores', () => {
    expect(validarPartido(partido(), temporada)).toEqual({});
  });

  it('obligatorios y límites', () => {
    expect(
      validarPartido(
        partido({
          equipo_uid: null,
          rival: ' ',
          lugar: '',
          jornada: '101',
          partes: '0',
          minutos_por_parte: '61',
        }),
        temporada,
      ),
    ).toEqual({
      equipo_uid: 'validation.required',
      rival: 'validation.required',
      lugar: 'validation.required',
      jornada: 'eventos.errores.jornada',
      partes: 'eventos.errores.partes',
      minutos_por_parte: 'eventos.errores.minutosPorParte',
    });
    expect(validarPartido(partido({ jornada: 'dos', partes: '' }), temporada)).toMatchObject({
      jornada: 'eventos.errores.jornada',
      partes: 'eventos.errores.partes',
    });
    expect(
      validarPartido(partido({ rival: 'x'.repeat(101), lugar: 'x'.repeat(201) }), temporada),
    ).toMatchObject({ rival: 'validation.tooLong', lugar: 'validation.tooLong' });
    expect(validarPartido(partido({ dia: new Date(2025, 6, 31) }), temporada).dia).toBe(
      'eventos.errores.fueraTemporada',
    );
    expect(
      validarPartido(
        partido({ recurso_uids: Array.from({ length: 21 }, (_, i) => `r${i}`) }),
        temporada,
      ).recurso_uids,
    ).toBe('validation.tooLong');
  });

  it('concentración antes del partido y como mucho 6 h antes', () => {
    const errorDe = (h: number, m = 0) =>
      validarPartido(partido({ hora_concentracion: hora(h, m) }), temporada).hora_concentracion;
    expect(errorDe(9, 15)).toBeUndefined();
    expect(errorDe(10)).toBeUndefined();
    expect(errorDe(10, 1)).toBe('eventos.errores.concentracionDespues');
    expect(errorDe(3, 59)).toBe('eventos.errores.concentracionLejos');
    expect(concentracionDe(partido({ hora_concentracion: hora(9, 15) }))).toEqual(
      new Date(2026, 2, 10, 9, 15),
    );
    expect(concentracionDe(partido())).toBeNull();
  });

  it('intervalo del partido según su configuración (o la de F11 si no es válida)', () => {
    const { inicio, fin } = intervaloDePartido(partido());
    expect(inicio).toEqual(new Date(2026, 2, 10, 10));
    expect((fin.getTime() - inicio.getTime()) / 60_000).toBe(80);
    const invalido = intervaloDePartido(partido({ partes: 'x' }));
    expect((invalido.fin.getTime() - invalido.inicio.getTime()) / 60_000).toBe(120);
  });

  it('de la entidad al formulario', () => {
    const p = {
      uid: 'p1',
      equipo_uid: 'eq-a',
      rival: 'CD Rival',
      condicion: 'visitante',
      fecha_inicio: new Date(2026, 2, 14, 11),
      hora_concentracion: new Date(2026, 2, 14, 10),
      lugar: 'Fuera',
      recurso_uids: [],
      competicion: 'copa',
      jornada: 3,
      configuracion: { partes: 2, minutos_por_parte: 30 },
      sistema_juego_uid: 's1',
    } as unknown as Partido;
    expect(partidoAInput(p)).toMatchObject({
      condicion: 'visitante',
      jornada: '3',
      partes: '2',
      minutos_por_parte: '30',
      sistema_juego_uid: 's1',
      hora_concentracion: p.hora_concentracion,
    });
    expect(partidoAInput({ ...p, jornada: undefined, sistema_juego_uid: undefined })).toMatchObject(
      {
        jornada: '',
        sistema_juego_uid: null,
      },
    );
  });

  it('enteros de texto', () => {
    expect(enteroDeTexto('')).toBeNull();
    expect(enteroDeTexto(' 12 ')).toBe(12);
    expect(enteroDeTexto('1.5')).toBeNaN();
  });
});

describe('cambio de última hora (Journey 2)', () => {
  const antes = {
    fecha_inicio: new Date(2026, 2, 12, 18),
    fecha_fin: new Date(2026, 2, 12, 19, 30),
    lugar: 'Campo 1',
  };

  it('solo con la convocatoria publicada y si cambia fecha, hora o lugar', () => {
    const otraHora = { ...antes, fecha_inicio: new Date(2026, 2, 12, 19) };
    expect(esCambioImportante(antes, otraHora, true)).toBe(true);
    expect(esCambioImportante(antes, otraHora, false)).toBe(false);
    expect(esCambioImportante(antes, { ...antes, lugar: ' Campo 1 ' }, true)).toBe(false);
    expect(esCambioImportante(antes, { ...antes, lugar: 'Campo 2' }, true)).toBe(true);
    expect(cambiaFechaHoraOLugar(antes, { ...antes, fecha_fin: new Date(2026, 2, 12, 20) })).toBe(
      true,
    );
    expect(
      cambiaFechaHoraOLugar(antes, { ...antes, hora_concentracion: new Date(2026, 2, 12, 17) }),
    ).toBe(true);
    expect(cambiaFechaHoraOLugar(antes, { ...antes })).toBe(false);
  });

  it('resumen neutro para la auditoría', () => {
    expect(fechaAuditoria(new Date(2026, 2, 5, 9, 7))).toBe('2026-03-05 09:07');
    expect(
      resumenCambio('Infantil A', antes, {
        fecha_inicio: new Date(2026, 2, 13, 19),
        fecha_fin: new Date(2026, 2, 13, 20, 30),
        hora_concentracion: new Date(2026, 2, 13, 18),
        lugar: 'Campo 2',
      }),
    ).toBe(
      'Infantil A · 2026-03-12 18:00 → 2026-03-13 19:00 · fin 2026-03-12 19:30 → 2026-03-13 20:30 · conc. — → 2026-03-13 18:00 · Campo 1 → Campo 2',
    );
    expect(resumenCambio('X', antes, antes)).toBe('X');
  });

  it('motivo de cancelación obligatorio y con límite', () => {
    expect(validarMotivoCancelacion('  ')).toBe('validation.required');
    expect(validarMotivoCancelacion('x'.repeat(501))).toBe('validation.tooLong');
    expect(validarMotivoCancelacion('Lluvia')).toBeNull();
  });

  it('conHora combina día y hora local', () => {
    expect(conHora(new Date(2026, 2, 1, 12), new Date(2020, 0, 1, 7, 45))).toEqual(
      new Date(2026, 2, 1, 7, 45),
    );
  });
});
