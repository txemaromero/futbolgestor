import { describe, expect, it } from 'vitest';

import {
  agruparPorCategoria,
  anadirJugador,
  descartarCambios,
  detectarConflictoAsignacion,
  disponibles,
  estadoInicial,
  filtrarDisponibles,
  FILTROS_DISPONIBLES_VACIOS,
  hayCambiosPendientes,
  limitePlantilla,
  planAsignacion,
  quitarJugador,
  validarAlta,
  type ContextoAlta,
  type JugadorAsignable,
} from './asignacion';

const temporada = { fecha_inicio: new Date(2025, 6, 1) };
const infantil = { uid: 'cat-inf', edad_min: 12, edad_max: 13, orden: 2 };
const alevin = { uid: 'cat-ale', edad_min: 10, edad_max: 11, orden: 1 };

function jugador(uid: string, anio: number | null, extra: Partial<JugadorAsignable> = {}) {
  return {
    persona_uid: uid,
    nombre: `Jugador ${uid}`,
    fecha_nacimiento: anio === null ? null : new Date(anio, 5, 15),
    genero: null,
    posicion: null,
    numero_camiseta: null,
    equipo_temporada_uid: null,
    equipo_anterior_uid: null,
    ...extra,
  } satisfies JugadorAsignable;
}

const ctx = (limite = 3): ContextoAlta => ({ limite, categoria: infantil, temporada });
const equipo = { uid: 'eq-1', jugadores_uids: ['p-1'] };

describe('limitePlantilla', () => {
  it('usa el del equipo, luego el del club y por defecto 25', () => {
    expect(limitePlantilla({ max_jugadores: 18 }, { max_jugadores_equipo: 22 })).toBe(18);
    expect(limitePlantilla({}, { max_jugadores_equipo: 22 })).toBe(22);
    expect(limitePlantilla({}, null)).toBe(25);
  });
});

describe('CU-06: validaciones al añadir', () => {
  it('añade un jugador libre de la edad de la categoría', () => {
    const { estado, resultado } = anadirJugador(estadoInicial(equipo), jugador('p-2', 2012), ctx());
    expect(resultado).toEqual({ tipo: 'ok', excepcionEdad: false, excepcionGenero: false });
    expect(estado.actuales).toEqual(['p-1', 'p-2']);
    expect(hayCambiosPendientes(estado)).toBe(true);
  });

  it('sin duplicados', () => {
    expect(validarAlta(estadoInicial(equipo), jugador('p-1', 2012), ctx())).toEqual({
      tipo: 'error',
      motivo: 'duplicado',
    });
  });

  it('rechaza a un jugador que ya está en otro equipo de la temporada', () => {
    const otro = jugador('p-2', 2012, { equipo_temporada_uid: 'eq-2' });
    expect(validarAlta(estadoInicial(equipo), otro, ctx())).toEqual({
      tipo: 'error',
      motivo: 'otro_equipo',
    });
    // Si su equipo es este (se quitó y se vuelve a añadir), se admite.
    const propio = jugador('p-9', 2012, { equipo_temporada_uid: 'eq-1' });
    expect(validarAlta(estadoInicial(equipo), propio, ctx()).tipo).toBe('ok');
  });

  it('límite de plantilla: obliga a quitar antes de añadir', () => {
    let estado = estadoInicial(equipo);
    estado = anadirJugador(estado, jugador('p-2', 2012), ctx(2)).estado;
    const lleno = anadirJugador(estado, jugador('p-3', 2012), ctx(2));
    expect(lleno.resultado).toEqual({ tipo: 'error', motivo: 'limite' });
    expect(lleno.estado).toBe(estado);
    const hueco = quitarJugador(estado, 'p-1');
    expect(anadirJugador(hueco, jugador('p-3', 2012), ctx(2)).resultado.tipo).toBe('ok');
  });

  it('fuera del rango de edad avisa y se puede forzar («Asignar de todos modos»)', () => {
    const mayor = jugador('p-2', 2010);
    const aviso = anadirJugador(estadoInicial(equipo), mayor, ctx());
    expect(aviso.resultado).toEqual({
      tipo: 'aviso_categoria',
      edad: 15,
      fueraEdad: true,
      fueraGenero: false,
    });
    expect(aviso.estado.actuales).toEqual(['p-1']);

    const forzado = anadirJugador(estadoInicial(equipo), mayor, ctx(), { forzar: true });
    expect(forzado.resultado).toEqual({ tipo: 'ok', excepcionEdad: true, excepcionGenero: false });
    expect(planAsignacion(forzado.estado).excepcionesEdad).toEqual(['p-2']);
  });

  it('sin fecha de nacimiento también requiere confirmación', () => {
    expect(validarAlta(estadoInicial(equipo), jugador('p-2', null), ctx())).toEqual({
      tipo: 'aviso_categoria',
      edad: null,
      fueraEdad: true,
      fueraGenero: false,
    });
  });

  it('de otro género que la categoría avisa y se puede forzar (BL-08)', () => {
    const femenina = (limite = 3): ContextoAlta => ({
      limite,
      categoria: { ...infantil, genero: 'femenino' },
      temporada,
    });
    const chico = jugador('p-2', 2012, { genero: 'masculino' });
    expect(validarAlta(estadoInicial(equipo), chico, femenina())).toEqual({
      tipo: 'aviso_categoria',
      edad: 13,
      fueraEdad: false,
      fueraGenero: true,
    });
    // Con la edad también fuera: un solo aviso con los dos motivos.
    expect(
      validarAlta(estadoInicial(equipo), jugador('p-3', 2010, { genero: 'masculino' }), femenina()),
    ).toMatchObject({ fueraEdad: true, fueraGenero: true });
    // Una chica, sin género en la ficha o en una categoría mixta: encaja.
    for (const j of [jugador('p-4', 2012, { genero: 'femenino' }), jugador('p-5', 2012)]) {
      expect(validarAlta(estadoInicial(equipo), j, femenina()).tipo).toBe('ok');
    }
    const mixta = { ...femenina(), categoria: { ...infantil, genero: 'mixto' as const } };
    expect(validarAlta(estadoInicial(equipo), chico, mixta).tipo).toBe('ok');

    let estado = anadirJugador(estadoInicial(equipo), chico, femenina(), { forzar: true }).estado;
    expect(planAsignacion(estado)).toMatchObject({
      excepcionesEdad: [],
      excepcionesGenero: ['p-2'],
    });
    estado = quitarJugador(estado, 'p-2');
    expect(estado.excepcionesGenero).toEqual([]);
  });

  it('sin categoría no se valida la edad', () => {
    const sinCategoria = { ...ctx(), categoria: null };
    expect(validarAlta(estadoInicial(equipo), jugador('p-2', null), sinCategoria)).toEqual({
      tipo: 'ok',
      excepcionEdad: false,
      excepcionGenero: false,
    });
  });

  it('volver a añadir sin forzar limpia la excepción', () => {
    let estado = anadirJugador(estadoInicial(equipo), jugador('p-2', 2010), ctx(), {
      forzar: true,
    }).estado;
    estado = quitarJugador(estado, 'p-2');
    expect(estado.excepcionesEdad).toEqual([]);
    estado = anadirJugador(estado, jugador('p-2', 2012), ctx()).estado;
    expect(estado.excepcionesEdad).toEqual([]);
  });
});

describe('CU-06: cambios pendientes y plan', () => {
  it('«Vas a asignar X y quitar Y»', () => {
    let estado = estadoInicial({ uid: 'eq-1', jugadores_uids: ['p-1', 'p-2'] });
    estado = anadirJugador(estado, jugador('p-3', 2012), ctx(5)).estado;
    estado = quitarJugador(estado, 'p-1');
    expect(planAsignacion(estado)).toEqual({
      jugadores_uids: ['p-2', 'p-3'],
      anadidos: ['p-3'],
      quitados: ['p-1'],
      excepcionesEdad: [],
      excepcionesGenero: [],
    });
  });

  it('quitar y volver a añadir no deja cambios', () => {
    let estado = estadoInicial(equipo);
    estado = quitarJugador(estado, 'p-1');
    estado = anadirJugador(
      estado,
      jugador('p-1', 2012, { equipo_temporada_uid: 'eq-1' }),
      ctx(),
    ).estado;
    expect(hayCambiosPendientes(estado)).toBe(false);
  });

  it('descartar vuelve a la plantilla original', () => {
    const estado = anadirJugador(estadoInicial(equipo), jugador('p-2', 2010), ctx(), {
      forzar: true,
    }).estado;
    expect(descartarCambios(estado)).toEqual(estadoInicial(equipo));
  });
});

describe('CU-06: conflicto al guardar («Conflicto detectado. Recarga los datos»)', () => {
  const conAlta = anadirJugador(estadoInicial(equipo), jugador('p-2', 2012), ctx()).estado;

  it('sin cambios concurrentes no hay conflicto', () => {
    expect(
      detectarConflictoAsignacion({
        estado: conAlta,
        equipoActual: { uid: 'eq-1', jugadores_uids: ['p-1'] },
        otrosEquipos: [{ uid: 'eq-2', jugadores_uids: ['p-7'] }],
      }),
    ).toBeNull();
  });

  it('otro coordinador asignó en paralelo al jugador a otro equipo', () => {
    expect(
      detectarConflictoAsignacion({
        estado: conAlta,
        equipoActual: { uid: 'eq-1', jugadores_uids: ['p-1'] },
        otrosEquipos: [{ uid: 'eq-2', jugadores_uids: ['p-2'] }],
      }),
    ).toEqual({ tipo: 'jugador_en_otro_equipo', jugadores: ['p-2'] });
  });

  it('también lo detecta por persona.equipo_uid (temporada activa)', () => {
    expect(
      detectarConflictoAsignacion({
        estado: conAlta,
        equipoActual: { uid: 'eq-1', jugadores_uids: ['p-1'] },
        otrosEquipos: [],
        equipoDePersona: { 'p-2': 'eq-3' },
      }),
    ).toEqual({ tipo: 'jugador_en_otro_equipo', jugadores: ['p-2'] });
  });

  it('un equipo borrado del que sigue el jugador no cuenta', () => {
    expect(
      detectarConflictoAsignacion({
        estado: conAlta,
        equipoActual: { uid: 'eq-1', jugadores_uids: ['p-1'] },
        otrosEquipos: [{ uid: 'eq-2', jugadores_uids: ['p-2'], eliminado_en: new Date() }],
        equipoDePersona: { 'p-2': 'eq-1' },
      }),
    ).toBeNull();
  });

  it('la plantilla cambió o el equipo se borró desde que se cargó', () => {
    const base = { estado: conAlta, otrosEquipos: [] };
    expect(
      detectarConflictoAsignacion({
        ...base,
        equipoActual: { uid: 'eq-1', jugadores_uids: ['p-1', 'p-5'] },
      }),
    ).toEqual({ tipo: 'equipo_modificado' });
    expect(detectarConflictoAsignacion({ ...base, equipoActual: null })).toEqual({
      tipo: 'equipo_modificado',
    });
    expect(
      detectarConflictoAsignacion({
        ...base,
        equipoActual: { uid: 'eq-1', jugadores_uids: ['p-1'], eliminado_en: new Date() },
      }),
    ).toEqual({ tipo: 'equipo_modificado' });
  });
});

describe('lista de disponibles', () => {
  const lista = [
    jugador('p-1', 2012),
    jugador('p-2', 2012, { nombre: 'Álvaro Gil', posicion: 'portero', numero_camiseta: 1 }),
    jugador('p-3', 2014, { posicion: 'delantero_centro', equipo_anterior_uid: 'eq-old' }),
    jugador('p-4', 2012, { equipo_temporada_uid: 'eq-2' }),
    jugador('p-5', null),
  ];

  it('excluye la plantilla actual y a los de otros equipos', () => {
    expect(disponibles(lista, estadoInicial(equipo)).map((j) => j.persona_uid)).toEqual([
      'p-2',
      'p-3',
      'p-5',
    ]);
  });

  it('filtra por texto (sin tildes), categoría, edad, posición y equipo anterior', () => {
    const f = (filtros: Partial<typeof FILTROS_DISPONIBLES_VACIOS>) =>
      filtrarDisponibles(
        lista,
        { ...FILTROS_DISPONIBLES_VACIOS, ...filtros },
        { temporada, categorias: [infantil, alevin] },
      ).map((j) => j.persona_uid);
    expect(f({ texto: 'alvaro' })).toEqual(['p-2']);
    expect(f({ texto: '1' })).toContain('p-2');
    expect(f({ categoriaUid: 'cat-ale' })).toEqual(['p-3']);
    expect(f({ categoriaUid: 'desconocida' })).toHaveLength(5);
    expect(f({ edad: 13 })).toEqual(['p-1', 'p-2', 'p-4']);
    expect(f({ grupo: 'POR' })).toEqual(['p-2']);
    expect(f({ grupo: 'DEL' })).toEqual(['p-3']);
    expect(f({ equipoAnteriorUid: 'eq-old' })).toEqual(['p-3']);
  });

  it('con género en la ficha, la categoría también filtra y agrupa por género (BL-08)', () => {
    const infantilF = {
      uid: 'cat-inf-f',
      edad_min: 12,
      edad_max: 13,
      orden: 2,
      genero: 'femenino' as const,
    };
    const infantilM = {
      uid: 'cat-inf-m',
      edad_min: 12,
      edad_max: 13,
      orden: 3,
      genero: 'masculino' as const,
    };
    const conGenero = [
      jugador('p-a', 2012, { genero: 'masculino' }),
      jugador('p-b', 2012, { genero: 'femenino' }),
      jugador('p-c', 2012),
    ];
    expect(
      agruparPorCategoria(conGenero, [infantilF, infantilM], temporada).map((g) => [
        g.categoria?.uid ?? null,
        g.jugadores.map((j) => j.persona_uid),
      ]),
    ).toEqual([
      // Sin género, la primera de su edad (como antes de BL-08).
      ['cat-inf-f', ['p-b', 'p-c']],
      ['cat-inf-m', ['p-a']],
    ]);
    const enCategoria = (uid: string) =>
      filtrarDisponibles(
        conGenero,
        { ...FILTROS_DISPONIBLES_VACIOS, categoriaUid: uid },
        { temporada, categorias: [infantilF, infantilM] },
      ).map((j) => j.persona_uid);
    expect(enCategoria('cat-inf-f')).toEqual(['p-b', 'p-c']);
    expect(enCategoria('cat-inf-m')).toEqual(['p-a', 'p-c']);
  });

  it('agrupa por categoría según la edad, con «sin categoría» al final', () => {
    const grupos = agruparPorCategoria(lista, [infantil, alevin], temporada);
    expect(
      grupos.map((g) => [g.categoria?.uid ?? null, g.jugadores.map((j) => j.persona_uid)]),
    ).toEqual([
      ['cat-ale', ['p-3']],
      ['cat-inf', ['p-2', 'p-1', 'p-4']],
      [null, ['p-5']],
    ]);
  });
});
