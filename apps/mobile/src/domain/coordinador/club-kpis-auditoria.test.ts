import { describe, expect, it } from 'vitest';

import type { Club, RegistroAuditoria } from '../../models';
import { CONFIGURACION_CLUB_POR_DEFECTO } from '../../models';
import {
  ACCIONES_AUDITORIA,
  filtrarAuditoria,
  FILTROS_AUDITORIA_VACIOS,
  MAX_RESUMEN,
  resumenCambios,
  resumenTexto,
} from './auditoria';
import {
  clubDesdeInput,
  colorTextoSobre,
  conPrenda,
  contraste,
  EQUIPACIONES_POR_DEFECTO,
  inicialesClub,
  inputDesdeClub,
  luminancia,
  normalizarHex,
  validarClub,
} from './club';
import { calcularKpis, porcentaje } from './kpis';

const club = {
  uid: 'club-a',
  nombre: 'Club Demo',
  nombre_corto: 'Demo',
  codigo_invitacion: 'ABCD2345',
  configuracion: { ...CONFIGURACION_CLUB_POR_DEFECTO },
  creado_en: null,
  creado_por: 'u',
  actualizado_en: null,
  actualizado_por: 'u',
  eliminado_en: null,
  eliminado_por: null,
} satisfies Club;

describe('identidad del club', () => {
  it('normaliza colores hex', () => {
    expect(normalizarHex('#abc')).toBe('#AABBCC');
    expect(normalizarHex(' 0b2a4a ')).toBe('#0B2A4A');
    expect(normalizarHex('rojo')).toBeNull();
  });

  it('elige el texto con más contraste sobre cada color', () => {
    expect(luminancia('#FFFFFF')).toBeCloseTo(1);
    expect(luminancia('#000000')).toBe(0);
    expect(contraste('#FFFFFF', '#000000')).toBeCloseTo(21);
    expect(colorTextoSobre('#0B2A4A')).toBe('#FFFFFF');
    expect(colorTextoSobre('#FACC15')).toBe('#111827');
  });

  it('iniciales del escudo', () => {
    expect(inicialesClub('Club Deportivo Demo Norte')).toBe('CDD');
    expect(inicialesClub('Demo')).toBe('DEM');
    expect(inicialesClub('')).toBe('');
  });

  it('cambia una prenda de una equipación', () => {
    const e = conPrenda(EQUIPACIONES_POR_DEFECTO, 'secundaria', 'medias', '#DC2626');
    expect(e.secundaria.medias).toBe('#DC2626');
    expect(e.principal).toEqual(EQUIPACIONES_POR_DEFECTO.principal);
  });
});

describe('formulario del club', () => {
  const input = inputDesdeClub(club);

  it('se carga con la configuración y las equipaciones por defecto', () => {
    expect(input).toMatchObject({
      nif: '',
      max_jugadores_equipo: '25',
      equipaciones: EQUIPACIONES_POR_DEFECTO,
    });
    expect(validarClub(input)).toEqual({});
  });

  it('valida obligatorios, formatos, rangos y colores', () => {
    const errores = validarClub({
      ...input,
      nombre: '',
      nombre_corto: 'x'.repeat(31),
      nif: 'x'.repeat(21),
      email: 'mal',
      telefono: 'abc',
      direccion: 'x'.repeat(301),
      max_jugadores_equipo: '0',
      horas_cierre_convocatoria: '200',
      equipaciones: conPrenda(input.equipaciones, 'principal', 'camiseta', 'azul'),
    });
    expect(errores).toEqual({
      nombre: 'validation.required',
      nombre_corto: 'validation.tooLong',
      nif: 'validation.tooLong',
      email: 'validation.emailInvalid',
      telefono: 'validation.phoneInvalid',
      direccion: 'validation.tooLong',
      max_jugadores_equipo: 'coordinador.errors.numero',
      horas_cierre_convocatoria: 'coordinador.errors.numero',
      equipaciones: 'coordinador.club.errors.color',
    });
    expect(validarClub({ ...input, nombre: 'x'.repeat(101), nombre_corto: '' })).toMatchObject({
      nombre: 'validation.tooLong',
      nombre_corto: 'validation.required',
    });
  });

  it('convierte a los cambios del club', () => {
    const cambios = clubDesdeInput({
      ...input,
      email: ' Info@Demo.ES ',
      nif: ' G123 ',
      max_jugadores_equipo: ' 22 ',
      equipaciones: conPrenda(input.equipaciones, 'principal', 'camiseta', '#abc'),
    });
    expect(cambios).toMatchObject({
      email: 'info@demo.es',
      nif: 'G123',
      telefono: undefined,
      configuracion: {
        ...CONFIGURACION_CLUB_POR_DEFECTO,
        max_jugadores_equipo: 22,
        zona_horaria: 'Europe/Madrid',
      },
    });
    expect(
      clubDesdeInput({ ...input, zona_horaria: 'Atlantic/Canary' }).configuracion,
    ).toMatchObject({ zona_horaria: 'Atlantic/Canary' });
    expect(cambios.equipaciones?.principal.camiseta).toBe('#AABBCC');
    expect(clubDesdeInput({ ...input, email: '' }).email).toBeUndefined();
  });

  it('respeta los datos guardados', () => {
    const conDatos = inputDesdeClub({
      ...club,
      nif: 'G1',
      email: 'a@b.es',
      telefono: '600',
      direccion: 'C/ Mayor',
      configuracion: undefined as never,
    });
    expect(conDatos).toMatchObject({
      nif: 'G1',
      email: 'a@b.es',
      telefono: '600',
      direccion: 'C/ Mayor',
    });
    expect(conDatos.amarillas_para_sancion).toBe('5');
    // Sin zona horaria guardada, la peninsular (BL-20); con ella, la suya.
    expect(conDatos.zona_horaria).toBe('Europe/Madrid');
    expect(
      inputDesdeClub({
        ...club,
        configuracion: { ...CONFIGURACION_CLUB_POR_DEFECTO, zona_horaria: 'Atlantic/Canary' },
      }).zona_horaria,
    ).toBe('Atlantic/Canary');
  });
});

describe('KPIs del dashboard (§8.2)', () => {
  it('cuenta solo lo vigente y calcula la asistencia', () => {
    const borrado = new Date();
    const kpis = calcularKpis({
      equipos: [
        { es_activo: true, eliminado_en: null },
        { es_activo: false, eliminado_en: null },
        { es_activo: true, eliminado_en: borrado },
      ],
      divisiones: [
        { es_activa: true, eliminado_en: null },
        { es_activa: false, eliminado_en: null },
      ],
      personas: [
        { roles: ['jugador'], estado: 'activo', bloqueado: false, eliminado_en: null },
        { roles: ['jugador'], estado: 'baja', bloqueado: false, eliminado_en: null },
        { roles: ['jugador'], estado: 'activo', bloqueado: true, eliminado_en: null },
        { roles: ['entrenador'], estado: 'activo', bloqueado: false, eliminado_en: null },
      ],
      asistencias: [
        { estado: 'presente' },
        { estado: 'presente' },
        { estado: 'justificado' },
        { estado: 'ausente' },
      ],
      salud: [
        { tipo: 'lesion', estado: 'activa', eliminado_en: null },
        { tipo: 'lesion', estado: 'en_recuperacion', eliminado_en: null },
        { tipo: 'lesion', estado: 'alta', eliminado_en: null },
        { tipo: 'enfermedad', estado: 'activa', eliminado_en: null },
      ],
      solicitudes: [{ estado: 'pendiente' }, { estado: 'rechazada' }],
    });
    expect(kpis).toEqual({
      equiposActivos: 1,
      divisionesEnCurso: 1,
      jugadoresActivos: 1,
      asistencia30d: 0.5,
      lesionesActivas: 2,
      solicitudesPendientes: 1,
    });
    expect(porcentaje(kpis.asistencia30d)).toBe(50);
    expect(porcentaje(null)).toBeNull();
  });
});

describe('auditoría', () => {
  const r = (
    uid: string,
    accion: RegistroAuditoria['accion'],
    dia: number | null,
    resumen?: string,
  ) =>
    ({
      uid,
      actor_uid: `u-${uid}`,
      accion,
      entidad: 'equipo',
      entidad_uid: 'eq-1',
      resumen,
      timestamp: dia === null ? null : new Date(2025, 8, dia),
    }) satisfies RegistroAuditoria;
  const registros = [
    r('a', 'asignacion_jugadores', 1, 'Infantil A: + Ana'),
    r('b', 'excepcion_edad', 3),
    r('c', 'cambio_roles', 2),
    r('d', 'otro', null),
  ];

  it('ordena de más reciente a más antiguo (pendientes primero) y filtra', () => {
    const f = (filtros: Partial<typeof FILTROS_AUDITORIA_VACIOS>) =>
      filtrarAuditoria(registros, { ...FILTROS_AUDITORIA_VACIOS, ...filtros }, (u) =>
        u === 'u-c' ? 'Berta' : u,
      ).map((x) => x.uid);
    expect(f({})).toEqual(['d', 'b', 'c', 'a']);
    expect(f({ accion: 'excepcion_edad' })).toEqual(['b']);
    expect(f({ desde: new Date(2025, 8, 2) })).toEqual(['b', 'c']);
    expect(f({ texto: 'berta' })).toEqual(['c']);
    expect(f({ texto: 'ana' })).toEqual(['a']);
    expect(ACCIONES_AUDITORIA).toContain('cierre_acta');
  });

  it('resúmenes legibles y acotados', () => {
    expect(resumenCambios('Infantil A', ['Ana', 'Luis'], ['Marta'])).toBe(
      'Infantil A: + Ana, Luis · − Marta',
    );
    expect(resumenCambios('Infantil A', [], [])).toBe('Infantil A');
    expect(
      resumenCambios(
        'X',
        Array.from({ length: 200 }, () => 'Nombre'),
        [],
      ).length,
    ).toBe(MAX_RESUMEN);
    expect(resumenTexto('corto')).toBe('corto');
  });
});
