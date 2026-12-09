import { describe, expect, it } from 'vitest';

import type { Division, Equipo } from '../../models';
import { AppError } from '../errors';
import {
  esEditable,
  idCopia,
  nombreTemporada,
  nombreTemporadaValido,
  ordenarTemporadas,
  planActivacion,
  planCopiaEstructura,
  slugTemporada,
  sugerirTemporada,
  temporadaAnterior,
  validarCopia,
  validarTemporada,
} from './temporadas';

const audit = {
  creado_en: null,
  creado_por: 'u',
  actualizado_en: null,
  actualizado_por: 'u',
  eliminado_en: null,
  eliminado_por: null,
};

const t = (uid: string, anio: number, extra = {}) => ({
  uid,
  slug: uid,
  fecha_inicio: new Date(anio, 6, 1),
  es_activa: false,
  estado: 'abierta' as const,
  eliminado_en: null,
  ...extra,
});

describe('nombre y slug', () => {
  it('formato AAAA/AA con años consecutivos', () => {
    expect(nombreTemporadaValido('2025/26')).toBe(true);
    expect(nombreTemporadaValido('2099/00')).toBe(true);
    expect(nombreTemporadaValido('2025/27')).toBe(false);
    expect(nombreTemporadaValido('25/26')).toBe(false);
    expect(nombreTemporada(2009)).toBe('2009/10');
    expect(slugTemporada(' 2025/26 ')).toBe('2025-26');
  });
});

describe('validarTemporada', () => {
  const existentes = [t('2024-25', 2024), t('2023-24', 2023, { eliminado_en: new Date() })];
  const ok = {
    nombre: '2025/26',
    fecha_inicio: new Date(2025, 6, 1),
    fecha_fin: new Date(2026, 5, 30),
  };

  it('acepta una temporada nueva y válida', () => {
    expect(validarTemporada(ok, existentes)).toEqual({});
  });

  it('obligatorios, formato y fechas', () => {
    expect(validarTemporada({ nombre: '', fecha_inicio: null, fecha_fin: null }, [])).toEqual({
      nombre: 'validation.required',
      fecha_inicio: 'validation.required',
      fecha_fin: 'validation.required',
    });
    expect(validarTemporada({ ...ok, nombre: '2025-26' }, []).nombre).toBe(
      'coordinador.temporadas.errors.nombre',
    );
    expect(validarTemporada({ ...ok, fecha_fin: ok.fecha_inicio }, []).fecha_fin).toBe(
      'coordinador.temporadas.errors.fechas',
    );
  });

  it('no repite una temporada existente (salvo la que se edita o las borradas)', () => {
    const dup = { ...ok, nombre: '2024/25' };
    expect(validarTemporada(dup, existentes).nombre).toBe(
      'coordinador.temporadas.errors.duplicada',
    );
    expect(validarTemporada(dup, existentes, '2024-25')).toEqual({});
    expect(validarTemporada({ ...ok, nombre: '2023/24' }, existentes)).toEqual({});
  });
});

describe('propuesta, orden y temporada anterior', () => {
  it('sugiere la siguiente a la más reciente', () => {
    expect(sugerirTemporada([t('a', 2024), t('b', 2025)], new Date(2026, 0, 1))).toEqual({
      nombre: '2026/27',
      fecha_inicio: new Date(2026, 6, 1),
      fecha_fin: new Date(2027, 5, 30),
    });
  });

  it('sin temporadas, la que está en curso (julio a junio)', () => {
    expect(sugerirTemporada([], new Date(2025, 9, 1)).nombre).toBe('2025/26');
    expect(sugerirTemporada([], new Date(2026, 2, 1)).nombre).toBe('2025/26');
  });

  it('ordena de más reciente a más antigua y encuentra la anterior', () => {
    const lista = [t('a', 2023), t('c', 2025), t('b', 2024)];
    expect(ordenarTemporadas(lista).map((x) => x.uid)).toEqual(['c', 'b', 'a']);
    expect(temporadaAnterior(lista, lista[1]!)?.uid).toBe('b');
    expect(temporadaAnterior(lista, lista[0]!)).toBeNull();
  });

  it('solo una temporada abierta es editable', () => {
    expect(esEditable({ estado: 'abierta' })).toBe(true);
    expect(esEditable({ estado: 'cerrada' })).toBe(false);
    expect(esEditable(null)).toBe(false);
  });
});

describe('planActivacion (solo una activa)', () => {
  it('activa la elegida y desactiva las demás', () => {
    const lista = [
      t('a', 2024, { es_activa: true }),
      t('b', 2025),
      t('c', 2023, { es_activa: true }),
    ];
    expect(planActivacion(lista, 'b')).toEqual({ activar: 'b', desactivar: ['a', 'c'] });
  });

  it('no activa una cerrada ni una inexistente', () => {
    expect(() => planActivacion([t('a', 2024, { estado: 'cerrada' })], 'a')).toThrow(AppError);
    expect(() => planActivacion([], 'x')).toThrow(AppError);
  });
});

describe('Copiar estructura a nueva temporada', () => {
  const division = {
    ...audit,
    uid: 'div-1',
    temporada_uid: 'old',
    categoria_uid: 'cat',
    nombre: 'Preferente',
    nivel: 1,
    es_activa: true,
  } satisfies Division;
  const borrada = { ...division, uid: 'div-x', eliminado_en: new Date() };
  const equipo = {
    ...audit,
    uid: 'eq-1',
    temporada_uid: 'old',
    categoria_uid: 'cat',
    division_uid: 'div-1',
    nombre: 'Infantil A',
    entrenador_principal_uid: 'p-coach',
    entrenadores_uids: ['p-coach'],
    ayudantes_uids: ['p-asist'],
    jugadores_uids: ['p-1', 'p-2'],
    max_jugadores: 20,
    sistema_juego_uid: 's-1',
    es_activo: true,
  } satisfies Equipo;
  const sinDivision = { ...equipo, uid: 'eq-2', division_uid: 'div-externa' };

  it('duplica divisiones y equipos con staff y sin jugadores', () => {
    const plan = planCopiaEstructura({
      origen: { divisiones: [division, borrada], equipos: [equipo, sinDivision] },
      destinoUid: 'new',
      existentes: { divisiones: [], equipos: [] },
    });
    expect(plan.divisiones).toEqual([
      {
        id: 'new--div-1',
        data: {
          temporada_uid: 'new',
          categoria_uid: 'cat',
          nombre: 'Preferente',
          nivel: 1,
          es_activa: true,
        },
      },
    ]);
    expect(plan.equipos[0]).toEqual({
      id: idCopia('new', 'eq-1'),
      data: expect.objectContaining({
        temporada_uid: 'new',
        division_uid: 'new--div-1',
        entrenador_principal_uid: 'p-coach',
        entrenadores_uids: ['p-coach'],
        ayudantes_uids: ['p-asist'],
        jugadores_uids: [],
        max_jugadores: 20,
        sistema_juego_uid: 's-1',
      }),
    });
    expect(plan.equipos[1]?.data.division_uid).toBeUndefined();
    expect(plan.omitidos).toBe(0);
  });

  it('es idempotente: no repite lo ya copiado', () => {
    const plan = planCopiaEstructura({
      origen: { divisiones: [division], equipos: [equipo] },
      destinoUid: 'new',
      existentes: { divisiones: [{ uid: 'new--div-1' }], equipos: [{ uid: 'new--eq-1' }] },
    });
    expect(plan).toEqual({ divisiones: [], equipos: [], omitidos: 2 });
  });

  it('opcionalmente sin staff', () => {
    const plan = planCopiaEstructura({
      origen: { divisiones: [], equipos: [equipo] },
      destinoUid: 'new',
      existentes: { divisiones: [], equipos: [] },
      incluirStaff: false,
    });
    expect(plan.equipos[0]?.data).toMatchObject({ entrenadores_uids: [], ayudantes_uids: [] });
    expect(plan.equipos[0]?.data.entrenador_principal_uid).toBeUndefined();
  });

  it('valida origen y destino', () => {
    expect(validarCopia({ uid: 'a' }, { uid: 'a', estado: 'abierta' })).toBe('misma');
    expect(validarCopia({ uid: 'a' }, { uid: 'b', estado: 'cerrada' })).toBe('cerrada');
    expect(validarCopia({ uid: 'a' }, { uid: 'b', estado: 'abierta' })).toBeNull();
    expect(validarCopia(null, null)).toBeNull();
  });
});
