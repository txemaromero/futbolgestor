import type { EstadoAsistencia, EventoTipo, ResumenAsistenciaEvento } from '../../models';
import { thresholds } from '../config/thresholds';

/**
 * Asistencia (§9.1): tasa, valoración del equipo, conteos por jugador, ranking, media del
 * equipo, asistencia mensual y últimos eventos. Los eventos traen el estado de cada jugador
 * en `asistencia_resumen` (ADR-0055).
 */

/**
 * Tasa de asistencia (§9.1): `presentes / registros`. Los justificados cuentan en el
 * denominador salvo que `justificadoCuenta` sea `false`. Sin registros → `null`.
 */
export function tasaAsistencia(
  registros: readonly { estado: EstadoAsistencia }[],
  justificadoCuenta: boolean = thresholds.asistencia.justificadoCuenta,
): number | null {
  const considerados = justificadoCuenta
    ? registros
    : registros.filter((r) => r.estado !== 'justificado');
  if (considerados.length === 0) return null;
  return considerados.filter((r) => r.estado === 'presente').length / considerados.length;
}

export type ValoracionAsistencia = 'buena' | 'mejorable' | 'baja';

export function valorarAsistencia(tasa: number): ValoracionAsistencia {
  if (tasa >= thresholds.asistencia.buena) return 'buena';
  if (tasa >= thresholds.asistencia.mejorable) return 'mejorable';
  return 'baja';
}

/** Evento con la lista pasada: el estado de cada jugador, sin motivos. */
export interface EventoAsistencia {
  uid: string;
  tipo: EventoTipo;
  equipo_uid: string;
  inicio: Date;
  /** Título del entrenamiento (puede estar vacío) o rival del partido. */
  titulo: string;
  resumen: ResumenAsistenciaEvento;
}

interface EventoFuente {
  uid: string;
  equipo_uid: string;
  fecha_inicio: Date;
  estado: string;
  eliminado_en?: Date | null;
  asistencia_resumen?: ResumenAsistenciaEvento;
}

/** Eventos no cancelados ni eliminados con lista pasada, en orden cronológico. */
export function eventosConAsistencia(
  entrenamientos: readonly (EventoFuente & { titulo?: string })[],
  partidos: readonly (EventoFuente & { rival: string })[],
): EventoAsistencia[] {
  const valido = (e: EventoFuente) =>
    !e.eliminado_en && e.estado !== 'cancelado' && e.asistencia_resumen !== undefined;
  const aEvento = (e: EventoFuente, tipo: EventoTipo, titulo: string): EventoAsistencia => ({
    uid: e.uid,
    tipo,
    equipo_uid: e.equipo_uid,
    inicio: e.fecha_inicio,
    titulo,
    resumen: e.asistencia_resumen ?? {},
  });
  return [
    ...entrenamientos.filter(valido).map((e) => aEvento(e, 'entrenamiento', e.titulo ?? '')),
    ...partidos.filter(valido).map((p) => aEvento(p, 'partido', p.rival)),
  ].sort((a, b) => a.inicio.getTime() - b.inicio.getTime() || a.uid.localeCompare(b.uid));
}

/** Eventos con inicio en `[desde, hasta]`. */
export function eventosEntre<T extends { inicio: Date }>(
  eventos: readonly T[],
  desde: Date,
  hasta: Date,
): T[] {
  return eventos.filter(
    (e) => e.inicio.getTime() >= desde.getTime() && e.inicio.getTime() <= hasta.getTime(),
  );
}

export interface ConteoAsistencia {
  /** Eventos en cuya lista figura el jugador. */
  convocado: number;
  presente: number;
  ausente: number;
  justificado: number;
  tasa: number | null;
}

export function conteoAsistencia(
  eventos: readonly Pick<EventoAsistencia, 'resumen'>[],
  jugadorUid: string,
  justificadoCuenta: boolean = thresholds.asistencia.justificadoCuenta,
): ConteoAsistencia {
  const registros = eventos
    .map((e) => e.resumen[jugadorUid])
    .filter((estado): estado is EstadoAsistencia => estado !== undefined);
  const cuenta = (estado: EstadoAsistencia) => registros.filter((r) => r === estado).length;
  return {
    convocado: registros.length,
    presente: cuenta('presente'),
    ausente: cuenta('ausente'),
    justificado: cuenta('justificado'),
    tasa: tasaAsistencia(
      registros.map((estado) => ({ estado })),
      justificadoCuenta,
    ),
  };
}

export interface FilaRanking {
  jugador_uid: string;
  tasa: number;
  presente: number;
  convocado: number;
}

/**
 * Ranking de asistencia (§9.1) de los jugadores con algún registro: de mayor a menor tasa y,
 * a igual tasa, más presencias primero.
 */
export function rankingAsistencia(
  eventos: readonly Pick<EventoAsistencia, 'resumen'>[],
  jugadores: readonly string[],
  justificadoCuenta: boolean = thresholds.asistencia.justificadoCuenta,
): FilaRanking[] {
  const filas: FilaRanking[] = [];
  for (const uid of new Set(jugadores)) {
    const c = conteoAsistencia(eventos, uid, justificadoCuenta);
    if (c.tasa !== null) {
      filas.push({ jugador_uid: uid, tasa: c.tasa, presente: c.presente, convocado: c.convocado });
    }
  }
  return filas.sort(
    (a, b) =>
      b.tasa - a.tasa || b.presente - a.presente || a.jugador_uid.localeCompare(b.jugador_uid),
  );
}

/** Media del equipo = media de las tasas individuales (§9.1). */
export function mediaAsistencia(ranking: readonly Pick<FilaRanking, 'tasa'>[]): number | null {
  if (ranking.length === 0) return null;
  return ranking.reduce((t, f) => t + f.tasa, 0) / ranking.length;
}

/** Puesto (1 = el mejor) del jugador; los empates comparten puesto. `null` si no figura. */
export function posicionRanking(
  ranking: readonly FilaRanking[],
  jugadorUid: string,
): number | null {
  const fila = ranking.find((f) => f.jugador_uid === jugadorUid);
  if (!fila) return null;
  const mejores = ranking.filter(
    (f) => f.tasa > fila.tasa || (f.tasa === fila.tasa && f.presente > fila.presente),
  );
  return mejores.length + 1;
}

/** Los N mejores y los N peores (el peor primero), sin repetir jugadores. */
export function extremosRanking(
  ranking: readonly FilaRanking[],
  n: number = thresholds.estadisticas.rankingExtremos,
): { mejores: FilaRanking[]; peores: FilaRanking[] } {
  const mejores = ranking.slice(0, n);
  const peores = ranking.slice(Math.max(n, ranking.length - n)).reverse();
  return { mejores, peores };
}

export interface MesAsistencia {
  /** Día 1 del mes. */
  mes: Date;
  presente: number;
  convocado: number;
  tasa: number | null;
}

/** Asistencia de los últimos N meses naturales (el actual incluido), del más antiguo al actual. */
export function asistenciaMensual(
  eventos: readonly Pick<EventoAsistencia, 'inicio' | 'resumen'>[],
  jugadorUid: string,
  hoy: Date,
  meses: number = thresholds.estadisticas.mesesAsistencia,
): MesAsistencia[] {
  const out: MesAsistencia[] = [];
  for (let i = meses - 1; i >= 0; i--) {
    const mes = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    const siguiente = new Date(mes.getFullYear(), mes.getMonth() + 1, 1);
    const delMes = eventos.filter(
      (e) =>
        e.inicio.getTime() >= mes.getTime() &&
        e.inicio.getTime() < siguiente.getTime() &&
        e.inicio.getTime() <= hoy.getTime(),
    );
    const c = conteoAsistencia(delMes, jugadorUid);
    out.push({ mes, presente: c.presente, convocado: c.convocado, tasa: c.tasa });
  }
  return out;
}

export interface EventoJugador {
  uid: string;
  tipo: EventoTipo;
  inicio: Date;
  titulo: string;
  estado: EstadoAsistencia;
}

/** Últimos N eventos del jugador con registro, el más reciente primero. */
export function ultimosEventosJugador(
  eventos: readonly EventoAsistencia[],
  jugadorUid: string,
  n: number = thresholds.estadisticas.ultimosEventos,
): EventoJugador[] {
  const out: EventoJugador[] = [];
  for (const e of [...eventos].sort((a, b) => b.inicio.getTime() - a.inicio.getTime())) {
    const estado = e.resumen[jugadorUid];
    if (estado === undefined) continue;
    out.push({ uid: e.uid, tipo: e.tipo, inicio: e.inicio, titulo: e.titulo, estado });
    if (out.length === n) break;
  }
  return out;
}

export type Tendencia = 'mejora' | 'empeora' | 'igual';

/**
 * Compara un valor con su referencia (la media del equipo, el mes anterior…). Más es mejor
 * salvo `menosEsMejor`. Diferencias menores que `margen` cuentan como iguales.
 */
export function tendencia(
  valor: number | null,
  referencia: number | null,
  opciones: { menosEsMejor?: boolean; margen?: number } = {},
): Tendencia | null {
  if (valor === null || referencia === null) return null;
  const diferencia = valor - referencia;
  if (Math.abs(diferencia) < (opciones.margen ?? 0.005)) return 'igual';
  const mejor = opciones.menosEsMejor ? diferencia < 0 : diferencia > 0;
  return mejor ? 'mejora' : 'empeora';
}
