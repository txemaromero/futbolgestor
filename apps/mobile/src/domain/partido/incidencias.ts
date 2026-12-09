import type { EntradaAlineacion, Incidencia, TipoIncidencia } from '../../models';
import { MAX_ANADIDO, minutoInicioParte, normalizarMinuto } from './reloj';

/**
 * Incidencias del partido (§8.7, §9.3): marcador derivado, situación de cada jugador propio
 * (en el campo, en el banquillo o expulsado), segunda amarilla automática y validación de
 * las sustituciones. Todo se calcula a partir de las incidencias **no anuladas**.
 */
export type IncidenciaPartido = Pick<
  Incidencia,
  | 'uid'
  | 'tipo'
  | 'equipo'
  | 'parte'
  | 'minuto'
  | 'minuto_anadido'
  | 'jugador_uid'
  | 'entra_uid'
  | 'sale_uid'
  | 'asistencia_uid'
  | 'dorsal_rival'
  | 'anulada'
  | 'registrado_en'
>;

/** Tipos que registra el staff con los botones (el resto los genera la máquina de estados). */
export type TipoRegistrable = 'gol' | 'gol_propia' | 'amarilla' | 'roja' | 'sustitucion';

export const TIPOS_REGISTRABLES: readonly TipoRegistrable[] = [
  'gol',
  'gol_propia',
  'amarilla',
  'roja',
  'sustitucion',
];

/** Lo que se puede deshacer (no el inicio o el fin de una parte ni las pausas). */
const DESHACIBLES: ReadonlySet<TipoIncidencia> = new Set([
  'gol',
  'gol_propia',
  'amarilla',
  'segunda_amarilla',
  'roja',
  'sustitucion',
]);

export const esGol = (tipo: TipoIncidencia) => tipo === 'gol' || tipo === 'gol_propia';
export const esExpulsion = (tipo: TipoIncidencia) => tipo === 'roja' || tipo === 'segunda_amarilla';

export function vigentes<T extends Pick<IncidenciaPartido, 'anulada'>>(incs: readonly T[]): T[] {
  return incs.filter((i) => !i.anulada);
}

/** Orden cronológico: parte, minuto, añadido y hora de registro (sin hora = la más reciente). */
export function compararIncidencias(a: IncidenciaPartido, b: IncidenciaPartido): number {
  const registro = (i: IncidenciaPartido) => i.registrado_en?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return (
    a.parte - b.parte ||
    a.minuto - b.minuto ||
    a.minuto_anadido - b.minuto_anadido ||
    registro(a) - registro(b)
  );
}

export function cronologico<T extends IncidenciaPartido>(incs: readonly T[]): T[] {
  return [...incs].sort(compararIncidencias);
}

/** Marcador = goles propios + goles en propia del rival, y viceversa (§9.3). */
export function marcador(incs: readonly IncidenciaPartido[]): { propio: number; rival: number } {
  let propio = 0;
  let rival = 0;
  for (const i of vigentes(incs)) {
    if (i.tipo === 'gol') {
      if (i.equipo === 'propio') propio++;
      else rival++;
    } else if (i.tipo === 'gol_propia') {
      if (i.equipo === 'propio') rival++;
      else propio++;
    }
  }
  return { propio, rival };
}

export type Situacion = 'campo' | 'banquillo' | 'expulsado';

export interface EstadoJugador {
  situacion: Situacion;
  amarillas: number;
}

/**
 * Situación de los jugadores de la alineación según las incidencias propias: los titulares
 * empiezan en el campo y los reservas en el banquillo. El sustituido vuelve al banquillo (en
 * fútbol base puede volver a entrar); el expulsado no vuelve a entrar.
 */
export function situacionJugadores(
  alineacion: readonly EntradaAlineacion[],
  incs: readonly IncidenciaPartido[],
): Map<string, EstadoJugador> {
  const mapa = new Map<string, EstadoJugador>(
    alineacion.map((a) => [
      a.jugador_uid,
      { situacion: a.es_titular ? 'campo' : 'banquillo', amarillas: 0 },
    ]),
  );
  const mover = (uid: string | undefined, situacion: Situacion) => {
    const j = uid ? mapa.get(uid) : undefined;
    if (j && j.situacion !== 'expulsado') j.situacion = situacion;
  };
  for (const i of cronologico(vigentes(incs))) {
    if (i.equipo !== 'propio') continue;
    const j = i.jugador_uid ? mapa.get(i.jugador_uid) : undefined;
    if (i.tipo === 'sustitucion') {
      mover(i.sale_uid, 'banquillo');
      mover(i.entra_uid, 'campo');
    } else if (i.tipo === 'amarilla' && j) {
      j.amarillas += 1;
    } else if (i.tipo === 'segunda_amarilla' && j) {
      j.amarillas = 2;
      j.situacion = 'expulsado';
    } else if (i.tipo === 'roja' && j) {
      j.situacion = 'expulsado';
    }
  }
  return mapa;
}

/** Amarillas de un dorsal rival (solo si se anotó el dorsal). */
function amarillasRival(incs: readonly IncidenciaPartido[], dorsal: number): number {
  return vigentes(incs).filter(
    (i) => i.equipo === 'rival' && i.tipo === 'amarilla' && i.dorsal_rival === dorsal,
  ).length;
}

/** Lo que el staff elige en el flujo de registro (tipo → jugador → confirmación). */
export interface EntradaIncidencia {
  tipo: TipoRegistrable;
  equipo: 'propio' | 'rival';
  jugador_uid?: string;
  sale_uid?: string;
  entra_uid?: string;
  asistencia_uid?: string;
  dorsal_rival?: number;
}

export type ErrorIncidencia =
  | 'jugadorRequerido'
  | 'expulsado'
  | 'noEnCampo'
  | 'noEnBanquillo'
  | 'noEnAlineacion'
  | 'mismoJugador';

export type IncidenciaPreparada = Omit<EntradaIncidencia, 'tipo'> & {
  tipo: Exclude<TipoIncidencia, 'pausa_hidratacion' | 'inicio_parte' | 'fin_parte'>;
  /** El jugador queda expulsado (roja o segunda amarilla). */
  expulsion: boolean;
};

export type ResultadoIncidencia =
  { ok: true; incidencia: IncidenciaPreparada } | { ok: false; error: ErrorIncidencia };

const error = (e: ErrorIncidencia): ResultadoIncidencia => ({ ok: false, error: e });

/**
 * Valida una incidencia y la completa: la segunda amarilla del mismo jugador (o del mismo
 * dorsal rival) se registra como `segunda_amarilla`, que implica la expulsión. Un expulsado
 * no recibe más incidencias; un gol lo marca alguien en el campo; en una sustitución sale uno
 * del campo y entra uno del banquillo.
 */
export function prepararIncidencia(
  entrada: EntradaIncidencia,
  alineacion: readonly EntradaAlineacion[],
  incs: readonly IncidenciaPartido[],
): ResultadoIncidencia {
  const ok = (
    tipo: IncidenciaPreparada['tipo'],
    campos: Pick<EntradaIncidencia, 'jugador_uid' | 'sale_uid' | 'entra_uid' | 'asistencia_uid'>,
  ): ResultadoIncidencia => ({
    ok: true,
    incidencia: {
      equipo: entrada.equipo,
      ...campos,
      dorsal_rival: entrada.equipo === 'rival' ? entrada.dorsal_rival : undefined,
      tipo,
      expulsion: esExpulsion(tipo),
    },
  });

  if (entrada.equipo === 'rival') {
    const dorsal = entrada.dorsal_rival;
    if (entrada.tipo === 'amarilla' && dorsal !== undefined && amarillasRival(incs, dorsal) >= 1) {
      return ok('segunda_amarilla', {});
    }
    return ok(entrada.tipo, {});
  }

  const estado = situacionJugadores(alineacion, incs);
  if (entrada.tipo === 'sustitucion') {
    if (!entrada.sale_uid || !entrada.entra_uid) return error('jugadorRequerido');
    if (entrada.sale_uid === entrada.entra_uid) return error('mismoJugador');
    const sale = estado.get(entrada.sale_uid);
    const entra = estado.get(entrada.entra_uid);
    if (!sale || !entra) return error('noEnAlineacion');
    if (sale.situacion === 'expulsado' || entra.situacion === 'expulsado')
      return error('expulsado');
    if (sale.situacion !== 'campo') return error('noEnCampo');
    if (entra.situacion !== 'banquillo') return error('noEnBanquillo');
    return ok('sustitucion', { sale_uid: entrada.sale_uid, entra_uid: entrada.entra_uid });
  }

  if (!entrada.jugador_uid) return error('jugadorRequerido');
  const jugador = estado.get(entrada.jugador_uid);
  if (!jugador) return error('noEnAlineacion');
  if (jugador.situacion === 'expulsado') return error('expulsado');
  const quien = { jugador_uid: entrada.jugador_uid };

  if (esGol(entrada.tipo)) {
    if (jugador.situacion !== 'campo') return error('noEnCampo');
    const asistencia = entrada.tipo === 'gol' ? entrada.asistencia_uid : undefined;
    if (asistencia) {
      if (asistencia === entrada.jugador_uid) return error('mismoJugador');
      if (estado.get(asistencia)?.situacion !== 'campo') return error('noEnCampo');
    }
    return ok(entrada.tipo, { ...quien, asistencia_uid: asistencia });
  }
  if (entrada.tipo === 'amarilla' && jugador.amarillas >= 1) {
    return ok('segunda_amarilla', quien);
  }
  return ok(entrada.tipo, quien);
}

/** Jugadores propios que se pueden elegir en cada paso del registro. */
export function candidatos(
  paso: 'jugador' | 'sale' | 'entra' | 'asistencia',
  tipo: TipoRegistrable,
  estado: ReadonlyMap<string, EstadoJugador>,
): string[] {
  const en = (s: Situacion) => [...estado].filter(([, e]) => e.situacion === s).map(([uid]) => uid);
  if (paso === 'sale' || paso === 'asistencia') return en('campo');
  if (paso === 'entra') return en('banquillo');
  if (esGol(tipo)) return en('campo');
  return [...en('campo'), ...en('banquillo')];
}

/** La última incidencia que se puede deshacer (la más recientemente registrada). */
export function ultimaDeshacible<T extends IncidenciaPartido>(incs: readonly T[]): T | null {
  const lista = vigentes(incs).filter((i) => DESHACIBLES.has(i.tipo));
  if (lista.length === 0) return null;
  return lista.reduce((ultima, i) =>
    (i.registrado_en?.getTime() ?? Number.MAX_SAFE_INTEGER) >=
    (ultima.registrado_en?.getTime() ?? Number.MAX_SAFE_INTEGER)
      ? i
      : ultima,
  );
}

// ---------------------------------------------------------------------------------------
// Corregir el minuto de una incidencia ya registrada (BL-17, ADR-0077)
// ---------------------------------------------------------------------------------------

/**
 * Lo que registró el staff y sigue vigente: no el inicio o el fin de una parte ni las pausas.
 * Es también lo que el coordinador puede anular con el acta cerrada (BL-16).
 */
export function esCorregible(i: Pick<IncidenciaPartido, 'tipo' | 'anulada'>): boolean {
  return !i.anulada && DESHACIBLES.has(i.tipo);
}

/** Lo que el staff habría elegido al registrarla (la segunda amarilla, como amarilla). */
function entradaDe(i: IncidenciaPartido): EntradaIncidencia {
  return {
    tipo: i.tipo === 'segunda_amarilla' ? 'amarilla' : (i.tipo as TipoRegistrable),
    equipo: i.equipo,
    jugador_uid: i.jugador_uid,
    sale_uid: i.sale_uid,
    entra_uid: i.entra_uid,
    asistencia_uid: i.asistencia_uid,
    dorsal_rival: i.dorsal_rival,
  };
}

/**
 * Incidencias que no cuadran con las anteriores en el orden del partido: un gol (o una
 * asistencia) de quien no está en el campo, un cambio con alguien que no estaba donde debía,
 * algo de un expulsado o una segunda amarilla sin la primera. Es la validación del registro
 * repetida en orden cronológico.
 */
export function incoherentes(
  alineacion: readonly EntradaAlineacion[],
  incs: readonly IncidenciaPartido[],
): Set<string> {
  const orden = cronologico(vigentes(incs));
  const malas = new Set<string>();
  orden.forEach((i, k) => {
    if (!DESHACIBLES.has(i.tipo)) return;
    const r = prepararIncidencia(entradaDe(i), alineacion, orden.slice(0, k));
    if (!r.ok || r.incidencia.tipo !== i.tipo) malas.add(i.uid);
  });
  return malas;
}

/**
 * Minutos (minuto + añadido) entre los que se puede poner una incidencia de una parte: desde
 * el primero de la parte hasta su final si ya terminó, o con el añadido máximo si sigue.
 */
export function limitesMinuto(
  parte: number,
  minutosPorParte: number,
  incs: readonly IncidenciaPartido[],
): { min: number; max: number } {
  const min = minutoInicioParte(parte, minutosPorParte) + 1;
  const fin = vigentes(incs).find((i) => i.tipo === 'fin_parte' && i.parte === parte);
  const max = fin ? fin.minuto + fin.minuto_anadido : minutosPorParte * parte + MAX_ANADIDO;
  return { min, max: Math.max(min, max) };
}

export type ResultadoCorreccion =
  | { ok: true; minuto: number; minuto_anadido: number; sinCambios: boolean }
  /** El nuevo minuto deja incoherente otra incidencia (o la propia): su `uid`. */
  | { ok: false; error: 'incoherente'; incidenciaUid: string };

/**
 * Corrige el minuto de una incidencia: dentro de su parte (la parte no cambia) y sin dejar el
 * partido incoherente. Si ya lo era antes del cambio, solo cuenta lo que el cambio estropea.
 */
export function corregirMinuto(
  incidencia: IncidenciaPartido,
  minutoTotal: number,
  contexto: {
    minutosPorParte: number;
    alineacion: readonly EntradaAlineacion[];
    incs: readonly IncidenciaPartido[];
  },
): ResultadoCorreccion {
  const { minutosPorParte, alineacion, incs } = contexto;
  const { min, max } = limitesMinuto(incidencia.parte, minutosPorParte, incs);
  const total = Math.min(max, Math.max(min, Math.round(minutoTotal)));
  const m = normalizarMinuto(incidencia.parte, total, minutosPorParte);
  const sinCambios = m.minuto === incidencia.minuto && m.anadido === incidencia.minuto_anadido;
  const corregidas = incs.map((i) =>
    i.uid === incidencia.uid ? { ...i, minuto: m.minuto, minuto_anadido: m.anadido } : i,
  );
  const antes = incoherentes(alineacion, incs);
  const despues = incoherentes(alineacion, corregidas);
  const nueva = cronologico(vigentes(corregidas)).find(
    (i) => despues.has(i.uid) && !antes.has(i.uid),
  );
  if (nueva) return { ok: false, error: 'incoherente', incidenciaUid: nueva.uid };
  return { ok: true, minuto: m.minuto, minuto_anadido: m.anadido, sinCambios };
}

// ---------------------------------------------------------------------------------------
// Anular con el acta cerrada (coordinador, BL-16, ADR-0079)
// ---------------------------------------------------------------------------------------

export type ResultadoAnulacion =
  | { ok: true }
  /** Sin ella deja de cuadrar otra incidencia (p. ej., el gol de quien entró en ese cambio). */
  | { ok: false; error: 'incoherente'; incidenciaUid: string };

/**
 * Anula una incidencia que registró el staff (las mismas que se corrigen, `esCorregible`) sin
 * dejar el partido incoherente: si otra depende de ella, primero hay que anular esa.
 */
export function comprobarAnulacion(
  incidencia: IncidenciaPartido,
  alineacion: readonly EntradaAlineacion[],
  incs: readonly IncidenciaPartido[],
): ResultadoAnulacion {
  const anuladas = incs.map((i) => (i.uid === incidencia.uid ? { ...i, anulada: true } : i));
  const antes = incoherentes(alineacion, incs);
  const despues = incoherentes(alineacion, anuladas);
  const nueva = cronologico(vigentes(anuladas)).find(
    (i) => despues.has(i.uid) && !antes.has(i.uid),
  );
  return nueva ? { ok: false, error: 'incoherente', incidenciaUid: nueva.uid } : { ok: true };
}

/** Goles en orden para el resumen: quién (o el dorsal rival) y en qué minuto. */
export function goles<T extends IncidenciaPartido>(incs: readonly T[]): T[] {
  return cronologico(vigentes(incs)).filter((i) => esGol(i.tipo));
}
