import type { Entrenamiento, EventoTipo, Partido } from '../../models';
import {
  inicioDelDia,
  intervaloEntrenamiento,
  intervaloPartido,
  solapan,
  sumarDias,
  type Intervalo,
} from '../intervalos';

/**
 * Disponibilidad de recursos (RF-008, §8.2): ocupación por día y franja a partir de los
 * entrenamientos y partidos que los usan. Los solapamientos al asignar un recurso a un evento
 * los detecta `detectarConflictos` (§9.4, Fase 4) con estas mismas funciones.
 */
export interface Ocupacion extends Intervalo {
  recurso_uid: string;
  evento_uid: string;
  evento_tipo: EventoTipo;
  equipo_uid: string;
  /** Título del entrenamiento o rival del partido. */
  titulo: string;
}

type EntrenamientoRecurso = Pick<
  Entrenamiento,
  'uid' | 'equipo_uid' | 'fecha_inicio' | 'fecha_fin' | 'recurso_uids' | 'titulo' | 'estado'
>;
type PartidoRecurso = Pick<
  Partido,
  'uid' | 'equipo_uid' | 'fecha_inicio' | 'configuracion' | 'recurso_uids' | 'rival' | 'estado'
>;

/** Una ocupación por recurso y evento; los eventos cancelados no ocupan. */
export function ocupaciones(
  entrenamientos: readonly EntrenamientoRecurso[],
  partidos: readonly PartidoRecurso[],
): Ocupacion[] {
  const lista: Ocupacion[] = [];
  for (const e of entrenamientos) {
    if (e.estado === 'cancelado') continue;
    for (const recurso of e.recurso_uids) {
      lista.push({
        ...intervaloEntrenamiento(e),
        recurso_uid: recurso,
        evento_uid: e.uid,
        evento_tipo: 'entrenamiento',
        equipo_uid: e.equipo_uid,
        titulo: e.titulo ?? '',
      });
    }
  }
  for (const p of partidos) {
    if (p.estado === 'cancelado') continue;
    for (const recurso of p.recurso_uids) {
      lista.push({
        ...intervaloPartido(p),
        recurso_uid: recurso,
        evento_uid: p.uid,
        evento_tipo: 'partido',
        equipo_uid: p.equipo_uid,
        titulo: p.rival,
      });
    }
  }
  return lista.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
}

export interface DiaOcupacion {
  /** 00:00 local del día. */
  dia: Date;
  ocupaciones: Ocupacion[];
}

/** Ocupación de un recurso en los 7 días desde `inicioSemana` (incluye eventos que cruzan días). */
export function ocupacionSemanal(
  recursoUid: string,
  todas: readonly Ocupacion[],
  inicioSemana: Date,
): DiaOcupacion[] {
  const inicio = inicioDelDia(inicioSemana);
  return Array.from({ length: 7 }, (_, i) => {
    const dia = sumarDias(inicio, i);
    const franja = { inicio: dia, fin: sumarDias(dia, 1) };
    return {
      dia,
      ocupaciones: todas.filter((o) => o.recurso_uid === recursoUid && solapan(o, franja)),
    };
  });
}

/** Pares de ocupaciones del mismo recurso que se solapan (doble reserva). */
export function solapamientosRecurso(todas: readonly Ocupacion[]): [Ocupacion, Ocupacion][] {
  const pares: [Ocupacion, Ocupacion][] = [];
  for (let i = 0; i < todas.length; i++) {
    for (let j = i + 1; j < todas.length; j++) {
      const a = todas[i];
      const b = todas[j];
      if (
        a &&
        b &&
        a.recurso_uid === b.recurso_uid &&
        a.evento_uid !== b.evento_uid &&
        solapan(a, b)
      ) {
        pares.push([a, b]);
      }
    }
  }
  return pares;
}

/** Porcentaje del horario útil (8:00–23:00) ocupado en un día, de 0 a 1. */
export const HORARIO_UTIL = { desde: 8, hasta: 23 } as const;

export function ocupacionDelDia(dia: DiaOcupacion): number {
  const desde = new Date(
    dia.dia.getFullYear(),
    dia.dia.getMonth(),
    dia.dia.getDate(),
    HORARIO_UTIL.desde,
  );
  const hasta = new Date(
    dia.dia.getFullYear(),
    dia.dia.getMonth(),
    dia.dia.getDate(),
    HORARIO_UTIL.hasta,
  );
  const total = hasta.getTime() - desde.getTime();
  // Unión de intervalos recortados al horario útil.
  const tramos = dia.ocupaciones
    .map((o) => ({
      inicio: Math.max(o.inicio.getTime(), desde.getTime()),
      fin: Math.min(o.fin.getTime(), hasta.getTime()),
    }))
    .filter((t) => t.fin > t.inicio)
    .sort((a, b) => a.inicio - b.inicio);
  let ocupado = 0;
  let cursor = -Infinity;
  for (const t of tramos) {
    const ini = Math.max(t.inicio, cursor);
    if (t.fin > ini) ocupado += t.fin - ini;
    cursor = Math.max(cursor, t.fin);
  }
  return Math.min(1, ocupado / total);
}
