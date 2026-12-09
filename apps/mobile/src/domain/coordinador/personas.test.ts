import { describe, expect, it } from 'vitest';

import type { DatosPrivados, Persona } from '../../models';
import { AppError } from '../errors';
import {
  alternarRol,
  CONSENTIMIENTO_VERSION,
  datosBasicos,
  datosPrivados,
  filtrarPersonas,
  FILTROS_PERSONAS_VACIOS,
  inputDesdePersona,
  nombreCompleto,
  PERSONA_INPUT_VACIO,
  planVinculoFamiliar,
  separarNombre,
  sugerirPersona,
  validarPersona,
} from './personas';

const audit = {
  creado_en: null,
  creado_por: 'u',
  actualizado_en: null,
  actualizado_por: 'u',
  eliminado_en: null,
  eliminado_por: null,
};

function persona(uid: string, extra: Partial<Persona> = {}): Persona {
  return {
    ...audit,
    uid,
    user_uid: null,
    nombre: 'Ana',
    apellidos: 'García',
    roles: ['jugador'],
    estado: 'activo',
    bloqueado: false,
    familiares_uids: [],
    tutelados_uids: [],
    ...extra,
  };
}

const hoy = new Date(2026, 0, 15);

describe('formulario de persona', () => {
  const valido = {
    ...PERSONA_INPUT_VACIO,
    nombre: 'Ana',
    apellidos: 'García',
    fecha_nacimiento: new Date(2013, 3, 2),
    consentimiento: true,
  };

  it('acepta un jugador menor con consentimiento', () => {
    expect(validarPersona(valido, hoy)).toEqual({});
  });

  it('exige nombre, apellidos, roles y fecha de nacimiento de los jugadores', () => {
    expect(validarPersona({ ...PERSONA_INPUT_VACIO, roles: [] }, hoy)).toEqual({
      nombre: 'validation.required',
      apellidos: 'validation.required',
      roles: 'coordinador.personas.errors.roles',
    });
    expect(validarPersona({ ...valido, fecha_nacimiento: null }, hoy).fecha_nacimiento).toBe(
      'coordinador.personas.errors.fechaNacimiento',
    );
  });

  it('un menor necesita la confirmación del consentimiento del tutor', () => {
    expect(validarPersona({ ...valido, consentimiento: false }, hoy).consentimiento).toBe(
      'coordinador.personas.errors.consentimiento',
    );
    const adulto = { ...valido, fecha_nacimiento: new Date(1990, 0, 1), consentimiento: false };
    expect(validarPersona(adulto, hoy)).toEqual({});
  });

  it('email, dorsal, teléfono, fecha futura y longitudes', () => {
    const errores = validarPersona(
      {
        ...valido,
        email: 'no-es-email',
        numero_camiseta: '100',
        telefono: 'abc',
        fecha_nacimiento: new Date(2027, 0, 1),
        alergias: 'x'.repeat(2001),
        direccion: 'x'.repeat(301),
      },
      hoy,
    );
    expect(errores).toMatchObject({
      email: 'validation.emailInvalid',
      numero_camiseta: 'coordinador.personas.errors.dorsal',
      telefono: 'validation.phoneInvalid',
      fecha_nacimiento: 'coordinador.personas.errors.fechaFutura',
      alergias: 'validation.tooLong',
      direccion: 'validation.tooLong',
    });
  });

  it('convierte el formulario en datos básicos y privados', () => {
    const input = {
      ...valido,
      email: ' Ana@Club.ES ',
      roles: ['jugador', 'coordinador'] as Persona['roles'],
      numero_camiseta: '7',
      posicion_habitual: 'portero' as const,
      contacto_nombre: 'Luis',
      contacto_telefono: '600111222',
      alergias: ' Polen ',
    };
    expect(datosBasicos(input)).toEqual({
      nombre: 'Ana',
      apellidos: 'García',
      email: 'ana@club.es',
      roles: ['coordinador', 'jugador'],
      estado: 'activo',
      numero_camiseta: 7,
      posicion_habitual: 'portero',
      pie_dominante: undefined,
    });
    expect(datosPrivados(input, { otorgadoPor: 'p-tutor', hoy })).toEqual({
      fecha_nacimiento: input.fecha_nacimiento,
      telefono: undefined,
      direccion: undefined,
      contacto_emergencia: { nombre: 'Luis', telefono: '600111222' },
      alergias_y_observaciones: 'Polen',
      consentimiento: { otorgado_por: 'p-tutor', fecha: hoy, version: CONSENTIMIENTO_VERSION },
    });
    expect(
      datosPrivados({ ...input, fecha_nacimiento: null }, { otorgadoPor: 'x', hoy }),
    ).toBeNull();
    const previo = { otorgado_por: 'p-old', fecha: new Date(2020, 0, 1), version: 'v0' };
    expect(
      datosPrivados(input, { otorgadoPor: 'p-tutor', hoy, consentimientoPrevio: previo })
        ?.consentimiento,
    ).toBe(previo);
    expect(
      datosPrivados(
        { ...input, consentimiento: false, contacto_nombre: '', contacto_telefono: '' },
        {
          otorgadoPor: 'x',
          hoy,
        },
      ),
    ).toMatchObject({ consentimiento: undefined, contacto_emergencia: undefined });
  });

  it('carga el formulario desde una persona y sus datos privados', () => {
    const privado = {
      ...audit,
      uid: 'datos',
      fecha_nacimiento: new Date(2013, 3, 2),
      telefono: '600',
      contacto_emergencia: { nombre: 'Luis', telefono: '611' },
      consentimiento: { otorgado_por: 'p', fecha: hoy, version: 'v' },
    } satisfies DatosPrivados;
    const input = inputDesdePersona(
      persona('p-1', { numero_camiseta: 9, email: 'a@b.es' }),
      privado,
    );
    expect(input).toMatchObject({
      numero_camiseta: '9',
      email: 'a@b.es',
      telefono: '600',
      contacto_nombre: 'Luis',
      consentimiento: true,
    });
    expect(inputDesdePersona(persona('p-1'), null)).toMatchObject({
      fecha_nacimiento: null,
      consentimiento: false,
      numero_camiseta: '',
    });
  });

  it('alterna roles en orden canónico', () => {
    expect(alternarRol(['jugador'], 'coordinador')).toEqual(['coordinador', 'jugador']);
    expect(alternarRol(['coordinador', 'jugador'], 'jugador')).toEqual(['coordinador']);
  });
});

describe('filtros de personas', () => {
  const personas = [
    persona('p-1', { nombre: 'Álvaro', apellidos: 'Zamora' }),
    persona('p-2', { nombre: 'Berta', apellidos: 'Alonso', roles: ['entrenador'] }),
    persona('p-3', { nombre: 'Carla', apellidos: 'Martín', estado: 'baja' }),
    persona('p-4', { nombre: 'Dani', apellidos: 'Ruiz', bloqueado: true, roles: ['familiar'] }),
  ];
  const equipos = [
    {
      uid: 'eq-1',
      categoria_uid: 'cat-1',
      entrenadores_uids: ['p-2'],
      ayudantes_uids: [],
      jugadores_uids: ['p-1'],
    },
    {
      uid: 'eq-2',
      categoria_uid: 'cat-2',
      entrenadores_uids: [],
      ayudantes_uids: [],
      jugadores_uids: ['p-3'],
    },
  ];
  const f = (filtros: Partial<typeof FILTROS_PERSONAS_VACIOS>) =>
    filtrarPersonas(personas, { ...FILTROS_PERSONAS_VACIOS, ...filtros }, equipos).map(
      (p) => p.uid,
    );

  it('ordena por apellidos y busca sin tildes', () => {
    expect(f({})).toEqual(['p-2', 'p-3', 'p-4', 'p-1']);
    expect(f({ texto: 'alvaro zam' })).toEqual(['p-1']);
  });

  it('por rol, estado (incluido bloqueado), equipo y categoría', () => {
    expect(f({ rol: 'entrenador' })).toEqual(['p-2']);
    expect(f({ estado: 'baja' })).toEqual(['p-3']);
    expect(f({ estado: 'bloqueado' })).toEqual(['p-4']);
    expect(f({ equipoUid: 'eq-1' })).toEqual(['p-2', 'p-1']);
    expect(f({ equipoUid: 'eq-x' })).toEqual([]);
    expect(f({ categoriaUid: 'cat-2' })).toEqual(['p-3']);
  });
});

describe('vínculo familiar ↔ jugador', () => {
  const familiar = persona('p-fam', { roles: ['familiar'], tutelados_uids: ['p-otro'] });
  const jug = persona('p-jug');

  it('vincula en ambos sentidos sin duplicar', () => {
    const plan = planVinculoFamiliar(familiar, jug, true);
    expect(plan).toEqual({
      familiar: { tutelados_uids: ['p-otro', 'p-jug'] },
      jugador: { familiares_uids: ['p-fam'] },
    });
    const otraVez = planVinculoFamiliar(
      { ...familiar, tutelados_uids: plan.familiar.tutelados_uids },
      { ...jug, familiares_uids: plan.jugador.familiares_uids },
      true,
    );
    expect(otraVez).toEqual(plan);
  });

  it('desvincula', () => {
    expect(
      planVinculoFamiliar(
        { ...familiar, tutelados_uids: ['p-otro', 'p-jug'] },
        { ...jug, familiares_uids: ['p-fam'] },
        false,
      ),
    ).toEqual({ familiar: { tutelados_uids: ['p-otro'] }, jugador: { familiares_uids: [] } });
  });

  it('exige los roles, distinta persona y máximo 20', () => {
    expect(() => planVinculoFamiliar(jug, jug, true)).toThrow(AppError);
    expect(() => planVinculoFamiliar(persona('x', { roles: ['jugador'] }), jug, true)).toThrow(
      AppError,
    );
    const lleno = { ...familiar, tutelados_uids: Array.from({ length: 20 }, (_, i) => `p-${i}`) };
    expect(() => planVinculoFamiliar(lleno, jug, true)).toThrow(AppError);
  });
});

describe('solicitudes', () => {
  it('propone la persona sin cuenta con el mismo email', () => {
    const lista = [
      persona('p-1', { email: 'ana@club.es', user_uid: 'u-ya' }),
      persona('p-2', { email: 'ana@club.es', estado: 'baja' }),
      persona('p-3', { email: 'ANA@club.es' }),
      persona('p-4'),
    ];
    expect(sugerirPersona(' ana@CLUB.es ', lista)?.uid).toBe('p-3');
    expect(sugerirPersona('otra@club.es', lista)).toBeNull();
    expect(sugerirPersona('', lista)).toBeNull();
  });

  it('separa nombre y apellidos', () => {
    expect(separarNombre(' Ana  García López ')).toEqual({
      nombre: 'Ana',
      apellidos: 'García López',
    });
    expect(separarNombre('Ana')).toEqual({ nombre: 'Ana', apellidos: '' });
    expect(nombreCompleto({ nombre: 'Ana', apellidos: '' })).toBe('Ana');
  });
});
