import { describe, expect, it } from 'vitest';

import type { EntradaAlineacion, EstadoPartido, PosicionSistema } from '../../models';
import {
  aplicarSistema,
  aReservas,
  asignarPuesto,
  cambiarDorsal,
  dorsalesDuplicados,
  primerPuestoLibre,
  puestoMasCercano,
  quitar,
  seccionesAlineacion,
  validarAlineacion,
  type CandidatoAlineacion,
} from './alineacion';
import { estadisticasPartido, jugaron, minutosJugados } from './estadisticas';
import {
  candidatos,
  corregirMinuto,
  esCorregible,
  goles,
  incoherentes,
  limitesMinuto,
  marcador,
  prepararIncidencia,
  situacionJugadores,
  ultimaDeshacible,
  type IncidenciaPartido,
} from './incidencias';
import {
  formatoMinuto,
  minutoPartido,
  normalizarMinuto,
  segundosPausadosAlReanudar,
} from './reloj';
import {
  amarillasComputables,
  descuentosSanciones,
  idSancion,
  sancionesDelPartido,
} from './sanciones';
import {
  ACCIONES_PARTIDO,
  accionesDisponibles,
  bloqueosInicio,
  enJuego,
  ESTADOS_PARTIDO,
  transicion,
  transicionValida,
  type AccionPartido,
} from './stateMachine';

const config = { partes: 2, minutos_por_parte: 30 };
const T0 = new Date(2026, 2, 14, 10, 0, 0);
const seg = (s: number) => new Date(T0.getTime() + s * 1000);

describe('máquina de estados (§8.7)', () => {
  const esperado: Record<string, Partial<Record<AccionPartido, string>>> = {
    'programado/0': { iniciar: 'en_curso/1' },
    'en_curso/1': { pausar: 'descanso/1', fin_parte: 'entre_partes/1' },
    'descanso/1': { reanudar: 'en_curso/1', fin_parte: 'entre_partes/1' },
    'entre_partes/1': { iniciar_parte: 'en_curso/2' },
    'en_curso/2': { pausar: 'descanso/2', fin_parte: 'finalizado/2' },
    'descanso/2': { reanudar: 'en_curso/2', fin_parte: 'finalizado/2' },
    'entre_partes/2': {},
    'finalizado/2': {},
    'cancelado/0': {},
  };

  it('cada estado × cada acción: solo las transiciones del diagrama', () => {
    for (const [clave, validas] of Object.entries(esperado)) {
      const [estado, parte] = clave.split('/') as [EstadoPartido, string];
      const p = { estado, parte_actual: Number(parte), configuracion: config };
      for (const accion of ACCIONES_PARTIDO) {
        const r = transicion(p, accion);
        expect(r ? `${r.estado}/${r.parte_actual}` : null, `${clave} + ${accion}`).toBe(
          validas[accion] ?? null,
        );
      }
      expect(accionesDisponibles(p)).toEqual(Object.keys(validas));
    }
  });

  it('un partido de una sola parte termina al acabarla; uno de cuatro pasa por tres intermedios', () => {
    const unaParte = { partes: 1, minutos_por_parte: 40 };
    expect(
      transicion({ estado: 'en_curso', parte_actual: 1, configuracion: unaParte }, 'fin_parte'),
    ).toEqual({ estado: 'finalizado', parte_actual: 1 });
    let p = {
      estado: 'programado' as EstadoPartido,
      parte_actual: 0,
      configuracion: { partes: 4, minutos_por_parte: 12 },
    };
    const visitados: string[] = [];
    for (const accion of [
      'iniciar',
      'fin_parte',
      'iniciar_parte',
      'fin_parte',
      'iniciar_parte',
      'fin_parte',
      'iniciar_parte',
      'fin_parte',
    ] as AccionPartido[]) {
      const r = transicion(p, accion);
      expect(r).not.toBeNull();
      p = { ...p, ...r };
      visitados.push(`${p.estado}/${p.parte_actual}`);
    }
    expect(visitados.filter((v) => v.startsWith('entre_partes'))).toHaveLength(3);
    expect(visitados.at(-1)).toBe('finalizado/4');
  });

  it('las transiciones que aceptan las reglas son las de la máquina (y cancelar)', () => {
    const generadas = new Set<string>();
    for (const [clave] of Object.entries(esperado)) {
      const [estado, parte] = clave.split('/') as [EstadoPartido, string];
      for (const accion of ACCIONES_PARTIDO) {
        const r = transicion(
          { estado, parte_actual: Number(parte), configuracion: config },
          accion,
        );
        if (r && r.estado !== estado) generadas.add(`${estado}>${r.estado}`);
      }
    }
    for (const desde of ESTADOS_PARTIDO) {
      for (const hasta of ESTADOS_PARTIDO) {
        const esperada =
          desde === hasta ||
          generadas.has(`${desde}>${hasta}`) ||
          (desde === 'programado' && hasta === 'cancelado');
        expect(transicionValida(desde, hasta), `${desde}>${hasta}`).toBe(esperada);
      }
    }
    expect(enJuego('descanso')).toBe(true);
    expect(enJuego('finalizado')).toBe(false);
  });

  it('gating del inicio: asistencia, titulares de la modalidad, dorsales y ausentes', () => {
    const titular = (uid: string, n: number): EntradaAlineacion => ({
      jugador_uid: uid,
      numero_camiseta: n,
      posicion: 'mediocentro',
      es_titular: true,
      orden: n,
    });
    const siete = Array.from({ length: 7 }, (_, i) => titular(`j${i}`, i + 1));
    expect(
      bloqueosInicio({
        asistencia_validada: true,
        alineacion: siete,
        requeridos: 7,
        ausentes: new Set(),
      }),
    ).toEqual([]);
    expect(
      bloqueosInicio({
        asistencia_validada: false,
        alineacion: [...siete.slice(1), titular('j9', 2)],
        requeridos: 7,
        ausentes: new Set(['j9']),
      }),
    ).toEqual(['asistencia', 'dorsales', 'ausentes']);
    expect(
      bloqueosInicio({
        asistencia_validada: true,
        alineacion: siete.slice(2),
        requeridos: 7,
        ausentes: new Set(),
      }),
    ).toEqual(['titulares']);
  });
});

describe('reloj (§9.3)', () => {
  const p = (parte: number, reloj: Parameters<typeof minutoPartido>[0]['reloj']) => ({
    parte_actual: parte,
    configuracion: config,
    reloj,
  });

  it("minuto 1 al empezar; 30'+5' en el añadido de la primera parte", () => {
    const r = { parte_iniciada_en: T0, pausado_desde: null, segundos_pausados: 0 };
    expect(minutoPartido(p(1, r), seg(0))).toEqual({ minuto: 1, anadido: 0, parte: 1 });
    expect(minutoPartido(p(1, r), seg(59))?.minuto).toBe(1);
    expect(minutoPartido(p(1, r), seg(60))?.minuto).toBe(2);
    const anadido = minutoPartido(p(1, r), seg(34 * 60 + 10));
    expect(anadido).toEqual({ minuto: 30, anadido: 5, parte: 1 });
    expect(formatoMinuto(anadido!)).toBe("30'+5'");
    expect(formatoMinuto({ minuto: 12, anadido: 0 })).toBe("12'");
  });

  it('la segunda parte cuenta desde 31 y las pausas no corren', () => {
    const r = { parte_iniciada_en: T0, pausado_desde: null, segundos_pausados: 120 };
    expect(minutoPartido(p(2, r), seg(0))?.minuto).toBe(31);
    expect(minutoPartido(p(2, r), seg(10 * 60))?.minuto).toBe(39);
    const pausado = { parte_iniciada_en: T0, pausado_desde: seg(300), segundos_pausados: 0 };
    expect(minutoPartido(p(1, pausado), seg(5000))?.minuto).toBe(6);
    expect(segundosPausadosAlReanudar(pausado, seg(420))).toBe(120);
    expect(
      segundosPausadosAlReanudar(
        { ...pausado, pausado_desde: null, segundos_pausados: 7 },
        seg(420),
      ),
    ).toBe(7);
  });

  it('sin empezar no hay minuto; sin hora de inicio (escritura pendiente) es el 1', () => {
    expect(minutoPartido(p(0, { segundos_pausados: 0 }), seg(0))).toBeNull();
    expect(
      minutoPartido(p(1, { parte_iniciada_en: null, segundos_pausados: 0 }), seg(500))?.minuto,
    ).toBe(1);
  });

  it('minuto editado a mano: no antes de la parte; el exceso es añadido', () => {
    expect(normalizarMinuto(2, 10, 30)).toEqual({ minuto: 31, anadido: 0 });
    expect(normalizarMinuto(2, 64, 30)).toEqual({ minuto: 60, anadido: 4 });
    expect(normalizarMinuto(1, 12.4, 30)).toEqual({ minuto: 12, anadido: 0 });
  });
});

const al = (
  uid: string,
  titular: boolean,
  orden: number,
  dorsal = orden + 1,
): EntradaAlineacion => ({
  jugador_uid: uid,
  numero_camiseta: dorsal,
  posicion: 'mediocentro',
  es_titular: titular,
  orden,
});
const alineacion = [
  al('a', true, 0),
  al('b', true, 1),
  al('c', true, 2),
  al('r1', false, 0, 12),
  al('r2', false, 1, 14),
];
let n = 0;
const inc = (i: Partial<IncidenciaPartido>): IncidenciaPartido => ({
  uid: `i${++n}`,
  tipo: 'gol',
  equipo: 'propio',
  parte: 1,
  minuto: 10,
  minuto_anadido: 0,
  anulada: false,
  registrado_en: seg(n),
  ...i,
});

describe('incidencias y marcador', () => {
  it('el marcador se deriva de las no anuladas, con los goles en propia', () => {
    const incs = [
      inc({ tipo: 'gol', jugador_uid: 'a' }),
      inc({ tipo: 'gol', equipo: 'rival', dorsal_rival: 9 }),
      inc({ tipo: 'gol_propia', equipo: 'rival' }),
      inc({ tipo: 'gol_propia', jugador_uid: 'b' }),
      inc({ tipo: 'gol', jugador_uid: 'c', anulada: true }),
      inc({ tipo: 'amarilla', jugador_uid: 'a' }),
    ];
    expect(marcador(incs)).toEqual({ propio: 2, rival: 2 });
    expect(goles(incs).map((g) => g.tipo)).toEqual(['gol', 'gol', 'gol_propia', 'gol_propia']);
  });

  it('segunda amarilla automática + expulsión; el expulsado no recibe más incidencias', () => {
    const incs = [inc({ tipo: 'amarilla', jugador_uid: 'a', minuto: 5 })];
    const r = prepararIncidencia(
      { tipo: 'amarilla', equipo: 'propio', jugador_uid: 'a' },
      alineacion,
      incs,
    );
    expect(r).toEqual({
      ok: true,
      incidencia: expect.objectContaining({
        tipo: 'segunda_amarilla',
        jugador_uid: 'a',
        expulsion: true,
      }),
    });
    const tras = [...incs, inc({ tipo: 'segunda_amarilla', jugador_uid: 'a', minuto: 20 })];
    expect(situacionJugadores(alineacion, tras).get('a')).toEqual({
      situacion: 'expulsado',
      amarillas: 2,
    });
    for (const tipo of ['gol', 'amarilla', 'roja'] as const) {
      expect(
        prepararIncidencia({ tipo, equipo: 'propio', jugador_uid: 'a' }, alineacion, tras),
      ).toEqual({ ok: false, error: 'expulsado' });
    }
    expect(
      prepararIncidencia(
        { tipo: 'sustitucion', equipo: 'propio', sale_uid: 'b', entra_uid: 'a' },
        alineacion,
        tras,
      ),
    ).toEqual({ ok: false, error: 'expulsado' });
    // Anulada la segunda amarilla, vuelve a poder jugar.
    tras[1] = { ...tras[1]!, anulada: true };
    expect(situacionJugadores(alineacion, tras).get('a')).toEqual({
      situacion: 'campo',
      amarillas: 1,
    });
  });

  it('segunda amarilla del mismo dorsal rival; sin dorsal, amarilla simple', () => {
    const incs = [inc({ tipo: 'amarilla', equipo: 'rival', dorsal_rival: 7 })];
    const r = (dorsal?: number) =>
      prepararIncidencia(
        { tipo: 'amarilla', equipo: 'rival', dorsal_rival: dorsal },
        alineacion,
        incs,
      );
    expect(r(7)).toMatchObject({
      ok: true,
      incidencia: { tipo: 'segunda_amarilla', dorsal_rival: 7 },
    });
    expect(r(8)).toMatchObject({ ok: true, incidencia: { tipo: 'amarilla', expulsion: false } });
    expect(r()).toMatchObject({
      ok: true,
      incidencia: { tipo: 'amarilla', dorsal_rival: undefined },
    });
  });

  it('roja directa y validaciones de gol: en el campo, asistencia de otro', () => {
    expect(
      prepararIncidencia({ tipo: 'roja', equipo: 'propio', jugador_uid: 'r1' }, alineacion, []),
    ).toMatchObject({
      ok: true,
      incidencia: { tipo: 'roja', expulsion: true },
    });
    expect(
      prepararIncidencia({ tipo: 'gol', equipo: 'propio', jugador_uid: 'r1' }, alineacion, []),
    ).toEqual({ ok: false, error: 'noEnCampo' });
    expect(
      prepararIncidencia(
        { tipo: 'gol', equipo: 'propio', jugador_uid: 'a', asistencia_uid: 'a' },
        alineacion,
        [],
      ),
    ).toEqual({ ok: false, error: 'mismoJugador' });
    expect(
      prepararIncidencia(
        { tipo: 'gol', equipo: 'propio', jugador_uid: 'a', asistencia_uid: 'r1' },
        alineacion,
        [],
      ),
    ).toEqual({ ok: false, error: 'noEnCampo' });
    expect(
      prepararIncidencia(
        { tipo: 'gol', equipo: 'propio', jugador_uid: 'a', asistencia_uid: 'b' },
        alineacion,
        [],
      ),
    ).toMatchObject({ ok: true, incidencia: { asistencia_uid: 'b' } });
    expect(prepararIncidencia({ tipo: 'gol', equipo: 'propio' }, alineacion, [])).toEqual({
      ok: false,
      error: 'jugadorRequerido',
    });
    expect(
      prepararIncidencia({ tipo: 'gol', equipo: 'propio', jugador_uid: 'x' }, alineacion, []),
    ).toEqual({ ok: false, error: 'noEnAlineacion' });
  });

  it('sustitución: sale uno del campo y entra uno del banquillo; el sustituido puede volver', () => {
    const sust = (sale: string, entra: string, incs: IncidenciaPartido[] = []) =>
      prepararIncidencia(
        { tipo: 'sustitucion', equipo: 'propio', sale_uid: sale, entra_uid: entra },
        alineacion,
        incs,
      );
    expect(sust('a', 'r1')).toMatchObject({
      ok: true,
      incidencia: { sale_uid: 'a', entra_uid: 'r1' },
    });
    expect(sust('r1', 'r2')).toEqual({ ok: false, error: 'noEnCampo' });
    expect(sust('a', 'b')).toEqual({ ok: false, error: 'noEnBanquillo' });
    expect(sust('a', 'a')).toEqual({ ok: false, error: 'mismoJugador' });
    expect(sust('a', 'zz')).toEqual({ ok: false, error: 'noEnAlineacion' });
    expect(
      prepararIncidencia({ tipo: 'sustitucion', equipo: 'propio', sale_uid: 'a' }, alineacion, []),
    ).toEqual({ ok: false, error: 'jugadorRequerido' });
    const hecha = [inc({ tipo: 'sustitucion', sale_uid: 'a', entra_uid: 'r1' })];
    expect(sust('r1', 'a', hecha)).toMatchObject({ ok: true });
    const estado = situacionJugadores(alineacion, hecha);
    expect(candidatos('sale', 'sustitucion', estado).sort()).toEqual(['b', 'c', 'r1']);
    expect(candidatos('entra', 'sustitucion', estado).sort()).toEqual(['a', 'r2']);
    expect(candidatos('jugador', 'gol', estado).sort()).toEqual(['b', 'c', 'r1']);
    expect(candidatos('jugador', 'amarilla', estado)).toHaveLength(5);
    expect(
      prepararIncidencia({ tipo: 'sustitucion', equipo: 'rival' }, alineacion, []),
    ).toMatchObject({ ok: true });
  });

  it('deshacer: la última registrada que no sea de estado ni esté anulada', () => {
    const incs = [
      inc({ tipo: 'inicio_parte', minuto: 0 }),
      inc({ tipo: 'gol', jugador_uid: 'a' }),
      inc({ tipo: 'amarilla', jugador_uid: 'b', minuto: 3 }),
      inc({ tipo: 'pausa_hidratacion' }),
      inc({ tipo: 'roja', jugador_uid: 'c', anulada: true }),
    ];
    expect(ultimaDeshacible(incs)?.tipo).toBe('amarilla');
    expect(ultimaDeshacible([incs[0]!])).toBeNull();
    expect(
      ultimaDeshacible([...incs, inc({ tipo: 'gol', jugador_uid: 'a', registrado_en: null })])
        ?.registrado_en,
    ).toBeNull();
  });
});

describe('corregir el minuto de una incidencia (BL-17)', () => {
  // Partes de 30': la 1.ª va del 1' al 30' (+ añadido), la 2.ª del 31' al 60'.
  const ctx = (incs: IncidenciaPartido[]) => ({ minutosPorParte: 30, alineacion, incs });

  it('solo lo que registró el staff y sigue vigente', () => {
    expect(esCorregible(inc({ tipo: 'gol' }))).toBe(true);
    expect(esCorregible(inc({ tipo: 'segunda_amarilla' }))).toBe(true);
    expect(esCorregible(inc({ tipo: 'sustitucion' }))).toBe(true);
    expect(esCorregible(inc({ tipo: 'gol', anulada: true }))).toBe(false);
    for (const tipo of ['inicio_parte', 'fin_parte', 'pausa_hidratacion'] as const) {
      expect(esCorregible(inc({ tipo }))).toBe(false);
    }
  });

  it('límites: dentro de su parte, hasta el final si ya terminó', () => {
    expect(limitesMinuto(1, 30, [])).toEqual({ min: 1, max: 60 });
    expect(limitesMinuto(2, 30, [])).toEqual({ min: 31, max: 90 });
    const fin = inc({ tipo: 'fin_parte', parte: 1, minuto: 30, minuto_anadido: 3 });
    expect(limitesMinuto(1, 30, [fin])).toEqual({ min: 1, max: 33 });
    expect(limitesMinuto(1, 30, [{ ...fin, anulada: true }])).toEqual({ min: 1, max: 60 });
  });

  it('cambia el minuto (con añadido) sin cambiar la parte; se ajusta a los límites', () => {
    const gol = inc({ tipo: 'gol', jugador_uid: 'a', minuto: 10 });
    expect(corregirMinuto(gol, 14, ctx([gol]))).toEqual({
      ok: true,
      minuto: 14,
      minuto_anadido: 0,
      sinCambios: false,
    });
    expect(corregirMinuto(gol, 32, ctx([gol]))).toMatchObject({ minuto: 30, minuto_anadido: 2 });
    expect(corregirMinuto(gol, 0, ctx([gol]))).toMatchObject({ minuto: 1, minuto_anadido: 0 });
    const fin = inc({ tipo: 'fin_parte', parte: 1, minuto: 30, minuto_anadido: 3 });
    expect(corregirMinuto(gol, 99, ctx([gol, fin]))).toMatchObject({
      minuto: 30,
      minuto_anadido: 3,
    });
    expect(corregirMinuto(gol, 10, ctx([gol]))).toMatchObject({ ok: true, sinCambios: true });
    const segunda = inc({ tipo: 'gol', jugador_uid: 'a', parte: 2, minuto: 40 });
    expect(corregirMinuto(segunda, 12, ctx([segunda]))).toMatchObject({ minuto: 31 });
  });

  it('no deja el partido incoherente: gol antes de entrar, cambio después de un gol del que entra', () => {
    // r1 entra por a en el 20' y marca en el 25'.
    const cambio = inc({ tipo: 'sustitucion', sale_uid: 'a', entra_uid: 'r1', minuto: 20 });
    const gol = inc({ tipo: 'gol', jugador_uid: 'r1', minuto: 25 });
    const incs = [cambio, gol];
    expect(incoherentes(alineacion, incs).size).toBe(0);
    expect(corregirMinuto(gol, 15, ctx(incs))).toEqual({
      ok: false,
      error: 'incoherente',
      incidenciaUid: gol.uid,
    });
    expect(corregirMinuto(cambio, 28, ctx(incs))).toEqual({
      ok: false,
      error: 'incoherente',
      incidenciaUid: gol.uid,
    });
    expect(corregirMinuto(cambio, 24, ctx(incs))).toMatchObject({ ok: true, minuto: 24 });
  });

  it('las amarillas y la expulsión siguen su orden', () => {
    const primera = inc({ tipo: 'amarilla', jugador_uid: 'b', minuto: 10 });
    const segunda = inc({ tipo: 'segunda_amarilla', jugador_uid: 'b', minuto: 20 });
    expect(corregirMinuto(primera, 25, ctx([primera, segunda]))).toMatchObject({
      ok: false,
      incidenciaUid: segunda.uid,
    });
    const roja = inc({ tipo: 'roja', jugador_uid: 'c', minuto: 30 });
    const golC = inc({ tipo: 'gol', jugador_uid: 'c', minuto: 20, asistencia_uid: 'b' });
    expect(corregirMinuto(roja, 15, ctx([golC, roja]))).toMatchObject({
      ok: false,
      incidenciaUid: golC.uid,
    });
    // La asistencia también tiene que estar en el campo.
    const cambioB = inc({ tipo: 'sustitucion', sale_uid: 'b', entra_uid: 'r2', minuto: 25 });
    expect(corregirMinuto(cambioB, 18, ctx([golC, cambioB]))).toMatchObject({ ok: false });
    // Del rival, la segunda amarilla del mismo dorsal.
    const r1 = inc({ tipo: 'amarilla', equipo: 'rival', dorsal_rival: 7, minuto: 5 });
    const r2 = inc({ tipo: 'segunda_amarilla', equipo: 'rival', dorsal_rival: 7, minuto: 9 });
    expect(corregirMinuto(r1, 12, ctx([r1, r2]))).toMatchObject({ ok: false });
    expect(corregirMinuto(r1, 8, ctx([r1, r2]))).toMatchObject({ ok: true, minuto: 8 });
  });

  it('si ya era incoherente, solo cuenta lo que estropea el cambio', () => {
    // Registrado así (el minuto se puede ajustar al registrar): r1 marca antes de entrar.
    const cambio = inc({ tipo: 'sustitucion', sale_uid: 'a', entra_uid: 'r1', minuto: 20 });
    const gol = inc({ tipo: 'gol', jugador_uid: 'r1', minuto: 15 });
    const amarilla = inc({ tipo: 'amarilla', jugador_uid: 'b', minuto: 5 });
    const incs = [cambio, gol, amarilla];
    expect([...incoherentes(alineacion, incs)]).toEqual([gol.uid]);
    expect(corregirMinuto(amarilla, 7, ctx(incs))).toMatchObject({ ok: true, minuto: 7 });
    // Y corregirla lo arregla.
    expect(corregirMinuto(gol, 22, ctx(incs))).toMatchObject({ ok: true, minuto: 22 });
  });
});

describe('minutos jugados y estadísticas (§9.3)', () => {
  it('titular, sustituido, suplente, expulsado y reentrada; el añadido no cuenta', () => {
    const incs = [
      inc({ tipo: 'sustitucion', sale_uid: 'a', entra_uid: 'r1', minuto: 20 }),
      inc({ tipo: 'roja', jugador_uid: 'b', parte: 2, minuto: 45 }),
      inc({ tipo: 'sustitucion', sale_uid: 'r1', entra_uid: 'a', parte: 2, minuto: 50 }),
      inc({ tipo: 'sustitucion', sale_uid: 'c', entra_uid: 'r2', minuto: 30, minuto_anadido: 3 }),
      inc({
        tipo: 'sustitucion',
        sale_uid: 'r2',
        entra_uid: 'c',
        parte: 2,
        minuto: 40,
        anulada: true,
      }),
    ];
    const m = minutosJugados(alineacion, incs, config);
    expect(Object.fromEntries(m)).toEqual({ a: 30, b: 45, c: 30, r1: 30, r2: 30 });
    expect([...jugaron(alineacion, incs)].sort()).toEqual(['a', 'b', 'c', 'r1', 'r2']);
  });

  it('el expulsado en el banquillo no entra; una fila por convocado', () => {
    const incs = [
      inc({ tipo: 'gol', jugador_uid: 'a', asistencia_uid: 'b' }),
      inc({ tipo: 'gol', jugador_uid: 'a', minuto: 15 }),
      inc({ tipo: 'gol_propia', jugador_uid: 'c', minuto: 16 }),
      inc({ tipo: 'amarilla', jugador_uid: 'b', minuto: 17 }),
      inc({ tipo: 'segunda_amarilla', jugador_uid: 'b', minuto: 40, parte: 2 }),
      inc({ tipo: 'roja', jugador_uid: 'r2', minuto: 18 }),
      inc({ tipo: 'sustitucion', sale_uid: 'c', entra_uid: 'r2', minuto: 25 }),
      inc({ tipo: 'gol', equipo: 'rival', minuto: 26 }),
    ];
    const stats = estadisticasPartido({
      alineacion,
      incidencias: incs,
      convocados: ['a', 'b', 'c', 'r1', 'r2', 'x'],
      configuracion: config,
    });
    const de = (uid: string) => stats.find((s) => s.jugador_uid === uid);
    expect(de('a')).toEqual({
      jugador_uid: 'a',
      convocado: true,
      titular: true,
      minutos: 60,
      goles: 2,
      goles_propia: 0,
      asistencias: 0,
      amarillas: 0,
      rojas: 0,
    });
    expect(de('b')).toMatchObject({ asistencias: 1, amarillas: 2, rojas: 1, minutos: 40 });
    expect(de('c')).toMatchObject({ goles_propia: 1, minutos: 25 });
    expect(de('r2')).toMatchObject({ rojas: 1, minutos: 0, titular: false });
    expect(de('x')).toMatchObject({ convocado: true, titular: false, minutos: 0 });
    expect(stats).toHaveLength(6);
  });
});

describe('sanciones (§8.7)', () => {
  const cfg = { amarillas_para_sancion: 5, partidos_sancion_roja: 2 };
  const fila = (uid: string, amarillas: number, rojas: number) => ({
    jugador_uid: uid,
    convocado: true,
    titular: true,
    minutos: 60,
    goles: 0,
    goles_propia: 0,
    asistencias: 0,
    amarillas,
    rojas,
  });

  it('roja directa (config), doble amarilla (1) y ciclo de amarillas al cruzar el múltiplo', () => {
    const s = sancionesDelPartido(
      [
        fila('roja', 0, 1),
        fila('doble', 2, 1),
        fila('ciclo', 1, 0),
        fila('casi', 1, 0),
        fila('diez', 1, 0),
      ],
      new Map([
        ['ciclo', 4],
        ['casi', 2],
        ['doble', 4],
        ['diez', 9],
      ]),
      cfg,
    );
    expect(s).toEqual([
      { jugador_uid: 'roja', motivo: 'roja', partidos_restantes: 2 },
      { jugador_uid: 'doble', motivo: 'roja', partidos_restantes: 1 },
      { jugador_uid: 'ciclo', motivo: 'acumulacion_amarillas', partidos_restantes: 1 },
      { jugador_uid: 'diez', motivo: 'acumulacion_amarillas', partidos_restantes: 1 },
    ]);
    expect(amarillasComputables({ amarillas: 2, rojas: 1 })).toBe(0);
    expect(amarillasComputables({ amarillas: 1, rojas: 1 })).toBe(1);
    expect(
      sancionesDelPartido([fila('r', 0, 1)], new Map(), {
        amarillas_para_sancion: 0,
        partidos_sancion_roja: 0,
      }),
    ).toEqual([]);
    expect(idSancion('p1', 'j1', 'roja')).toBe('p1_j1_roja');
  });

  it('descuenta a quien no jugó; no a las del mismo partido ni a las cumplidas', () => {
    const vigentes = [
      { uid: 's1', jugador_uid: 'x', partidos_restantes: 2, origen_partido_uid: 'p0' },
      { uid: 's2', jugador_uid: 'a', partidos_restantes: 1, origen_partido_uid: 'p0' },
      { uid: 's3', jugador_uid: 'y', partidos_restantes: 1, origen_partido_uid: 'p1' },
      { uid: 's4', jugador_uid: 'z', partidos_restantes: 0, origen_partido_uid: 'p0' },
    ];
    expect(descuentosSanciones(vigentes, new Set(['a']), 'p1')).toEqual([
      { uid: 's1', partidos_restantes: 1 },
    ]);
  });
});

describe('alineación (LineupEditor)', () => {
  const sistema: PosicionSistema[] = [
    { posicion: 'portero', x: 0.5, y: 0.92 },
    { posicion: 'defensa_central', x: 0.5, y: 0.7 },
    { posicion: 'delantero_centro', x: 0.5, y: 0.2 },
  ];
  const cand = (uid: string, dorsal: number | null, nombre = uid): CandidatoAlineacion => ({
    jugador_uid: uid,
    nombre,
    dorsal,
  });
  const plantilla = [
    cand('p9', 9),
    cand('p1', 1),
    cand('p5', 5),
    cand('p14', 14),
    cand('p3', 3),
    cand('sin', null, 'Zoe'),
    cand('p2', 2),
  ];

  it('ordena titulares, reservas y disponibles por dorsal', () => {
    let a: EntradaAlineacion[] = [];
    a = asignarPuesto(a, cand('p9', 9), 2, sistema);
    a = asignarPuesto(a, cand('p1', 1), 0, sistema);
    a = asignarPuesto(a, cand('p5', 5), 1, sistema);
    a = aReservas(a, cand('p14', 14));
    a = aReservas(a, cand('p3', 3));
    const s = seccionesAlineacion(a, plantilla);
    expect(s.titulares.map((f) => f.dorsal)).toEqual([1, 5, 9]);
    expect(s.reservas.map((f) => f.dorsal)).toEqual([3, 14]);
    expect(s.disponibles.map((f) => f.dorsal)).toEqual([2, null]);
    expect(s.titulares.map((f) => f.posicion)).toEqual([
      'portero',
      'defensa_central',
      'delantero_centro',
    ]);
  });

  it('asignar a un puesto ocupado intercambia; quitar y reservas liberan el puesto', () => {
    let a = asignarPuesto([], cand('p1', 1), 0, sistema);
    a = asignarPuesto(a, cand('p5', 5), 1, sistema);
    // Titular a otro puesto ocupado: intercambian puestos.
    a = asignarPuesto(a, cand('p1', 1), 1, sistema);
    expect(a.find((x) => x.jugador_uid === 'p1')).toMatchObject({
      orden: 1,
      posicion: 'defensa_central',
    });
    expect(a.find((x) => x.jugador_uid === 'p5')).toMatchObject({ orden: 0, posicion: 'portero' });
    // Reserva a un puesto ocupado: el ocupante va al banquillo.
    a = aReservas(a, cand('p3', 3));
    a = asignarPuesto(a, cand('p3', 3), 0, sistema);
    expect(a.find((x) => x.jugador_uid === 'p5')).toMatchObject({ es_titular: false, orden: 0 });
    // Disponible a un puesto ocupado: el ocupante vuelve a disponibles.
    a = asignarPuesto(a, cand('p2', 2), 0, sistema);
    expect(a.some((x) => x.jugador_uid === 'p3')).toBe(false);
    expect(asignarPuesto(a, cand('p2', 2), 0, sistema)).toEqual(a);
    expect(primerPuestoLibre(a, 3)).toBe(2);
    a = aReservas(a, cand('p2', 2));
    expect(primerPuestoLibre(a, 3)).toBe(0);
    expect(aReservas(a, cand('p2', 2))).toEqual(a);
    a = quitar(a, 'p5');
    expect(a.filter((x) => !x.es_titular).map((x) => [x.jugador_uid, x.orden])).toEqual([
      ['p2', 0],
    ]);
  });

  it('dorsal por partido, duplicados y validación', () => {
    let a = asignarPuesto([], cand('p1', 1), 0, sistema);
    a = asignarPuesto(a, cand('p5', 5), 1, sistema);
    expect(validarAlineacion(a, 3)).toBeNull();
    a = cambiarDorsal(a, 'p5', 1);
    expect([...dorsalesDuplicados(a)]).toEqual([1]);
    expect(validarAlineacion(a, 3)).toBe('dorsalesDuplicados');
    expect(validarAlineacion(cambiarDorsal(a, 'p5', 0), 3)).toBe('dorsalInvalido');
    expect(validarAlineacion(cambiarDorsal(a, 'p5', 7), 1)).toBe('demasiadosTitulares');
    // Sin dorsal habitual: 0 hasta que se edite (no se puede guardar así).
    expect(asignarPuesto([], cand('sin', null), 0, sistema)[0]?.numero_camiseta).toBe(0);
  });

  it('cambiar de sistema conserva los puestos por índice; los que no caben, al banquillo', () => {
    let a = asignarPuesto([], cand('p1', 1), 0, sistema);
    a = asignarPuesto(a, cand('p9', 9), 2, sistema);
    const otro: PosicionSistema[] = [
      { posicion: 'portero', x: 0.5, y: 0.9 },
      { posicion: 'mediapunta', x: 0.5, y: 0.4 },
    ];
    const b = aplicarSistema(a, otro);
    expect(b.find((x) => x.jugador_uid === 'p1')).toMatchObject({
      es_titular: true,
      posicion: 'portero',
    });
    expect(b.find((x) => x.jugador_uid === 'p9')).toMatchObject({ es_titular: false, orden: 0 });
  });

  it('soltar sobre el campo: el puesto más cercano dentro del radio; ausentes fuera', () => {
    expect(puestoMasCercano(0.52, 0.22, sistema)).toBe(2);
    expect(puestoMasCercano(0.5, 0.75, sistema)).toBe(1);
    expect(puestoMasCercano(0.05, 0.05, sistema)).toBeNull();
    const a = asignarPuesto([], cand('p1', 1), 0, sistema);
    const s = seccionesAlineacion(a, plantilla, new Set(['p1', 'p2']));
    expect(s.titulares[0]?.ausente).toBe(true);
    expect(s.disponibles.some((f) => f.jugador_uid === 'p2')).toBe(false);
  });
});
