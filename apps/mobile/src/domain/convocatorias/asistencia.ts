import type {
  Asistencia,
  EstadoAsistencia,
  MotivoAusencia,
  RespuestaConvocatoria,
  ResumenAsistenciaEvento,
} from '../../models';

/**
 * Pase de lista (CU-04, §8.5) y validación de asistencia de partido: orden, valores por
 * defecto a partir de las respuestas, cambios por fila, resumen y lesiones a escalar.
 */
export interface FilaAsistencia {
  jugador_uid: string;
  estado: EstadoAsistencia;
  motivo?: MotivoAusencia;
  nota?: string;
}

/**
 * Resumen del pase de lista que se guarda en el evento (ADR-0055): el estado de cada jugador,
 * sin motivo ni nota.
 */
export function resumenParaEvento(filas: readonly FilaAsistencia[]): ResumenAsistenciaEvento {
  return Object.fromEntries(filas.map((f) => [f.jugador_uid, f.estado]));
}

/** Motivos de ausencia o justificación (§6). */
export const MOTIVOS_ASISTENCIA: readonly MotivoAusencia[] = [
  'lesion',
  'enfermedad',
  'permiso',
  'estudios',
  'sin_justificar',
  'otro',
];

type Respuestas = ReadonlyMap<string, Pick<RespuestaConvocatoria, 'estado' | 'motivo'>>;

const RANGO: Record<string, number> = { confirmada: 0, pendiente: 1, rechazada: 2 };

/** Primero los confirmados, luego los pendientes y al final los que rechazaron (estable). */
export function ordenarParaPaseLista(
  jugadores: readonly string[],
  respuestas: Respuestas,
): string[] {
  const rango = (uid: string) => RANGO[respuestas.get(uid)?.estado ?? 'pendiente'] ?? 1;
  return jugadores
    .map((uid, i) => ({ uid, i }))
    .sort((a, b) => rango(a.uid) - rango(b.uid) || a.i - b.i)
    .map((x) => x.uid);
}

/**
 * Filas iniciales: el registro guardado si existe; si no, presentes los confirmados y
 * pendientes y ausentes, con su motivo, los que rechazaron.
 */
export function filasIniciales(
  jugadores: readonly string[],
  respuestas: Respuestas,
  existentes: ReadonlyMap<string, Pick<Asistencia, 'estado' | 'motivo' | 'nota'>>,
): FilaAsistencia[] {
  return ordenarParaPaseLista(jugadores, respuestas).map((uid) => {
    const guardada = existentes.get(uid);
    if (guardada) {
      return {
        jugador_uid: uid,
        estado: guardada.estado,
        ...(guardada.motivo ? { motivo: guardada.motivo } : {}),
        ...(guardada.nota ? { nota: guardada.nota } : {}),
      };
    }
    const r = respuestas.get(uid);
    if (r?.estado === 'rechazada') {
      return { jugador_uid: uid, estado: 'ausente', ...(r.motivo ? { motivo: r.motivo } : {}) };
    }
    return { jugador_uid: uid, estado: 'presente' };
  });
}

/** Tocar la fila alterna presente ↔ ausente (sin motivo). */
export function alternarFila(fila: FilaAsistencia): FilaAsistencia {
  return fila.estado === 'presente'
    ? {
        jugador_uid: fila.jugador_uid,
        estado: 'ausente',
        ...(fila.nota ? { nota: fila.nota } : {}),
      }
    : {
        jugador_uid: fila.jugador_uid,
        estado: 'presente',
        ...(fila.nota ? { nota: fila.nota } : {}),
      };
}

/** Fija el estado; `presente` no lleva motivo. */
export function fijarEstado(
  fila: FilaAsistencia,
  estado: EstadoAsistencia,
  motivo?: MotivoAusencia,
): FilaAsistencia {
  return {
    jugador_uid: fila.jugador_uid,
    estado,
    ...(estado !== 'presente' && motivo ? { motivo } : {}),
    ...(fila.nota ? { nota: fila.nota } : {}),
  };
}

export function actualizarFila(
  filas: readonly FilaAsistencia[],
  jugadorUid: string,
  cambio: (f: FilaAsistencia) => FilaAsistencia,
): FilaAsistencia[] {
  return filas.map((f) => (f.jugador_uid === jugadorUid ? cambio(f) : f));
}

export interface ResumenAsistencia {
  presentes: number;
  ausentes: number;
  justificados: number;
  /** Ausentes por lesión (para el resumen «1 ausente (lesión)»). */
  ausentesLesion: number;
}

export function resumenAsistencia(filas: readonly FilaAsistencia[]): ResumenAsistencia {
  return {
    presentes: filas.filter((f) => f.estado === 'presente').length,
    ausentes: filas.filter((f) => f.estado === 'ausente').length,
    justificados: filas.filter((f) => f.estado === 'justificado').length,
    ausentesLesion: filas.filter((f) => f.estado === 'ausente' && f.motivo === 'lesion').length,
  };
}

/** Validación: «¿El entrenamiento fue cancelado?» si hay jugadores y nadie está presente. */
export function nadiePresente(filas: readonly FilaAsistencia[]): boolean {
  return filas.length > 0 && filas.every((f) => f.estado !== 'presente');
}

/**
 * Jugadores con motivo `lesion` que no lo tenían en el registro guardado: se escalan al
 * coordinador y al entrenador y se crea su incidencia de salud (§8.5), una sola vez.
 */
export function nuevasLesiones(
  filas: readonly FilaAsistencia[],
  existentes: ReadonlyMap<string, Pick<Asistencia, 'motivo'>>,
): string[] {
  return filas
    .filter((f) => f.estado !== 'presente' && f.motivo === 'lesion')
    .filter((f) => existentes.get(f.jugador_uid)?.motivo !== 'lesion')
    .map((f) => f.jugador_uid);
}

/** Filas que cambian respecto a lo guardado (o que no estaban guardadas). */
export function filasCambiadas(
  filas: readonly FilaAsistencia[],
  existentes: ReadonlyMap<string, Pick<Asistencia, 'estado' | 'motivo' | 'nota'>>,
): FilaAsistencia[] {
  return filas.filter((f) => {
    const g = existentes.get(f.jugador_uid);
    return (
      !g ||
      g.estado !== f.estado ||
      (g.motivo ?? null) !== (f.motivo ?? null) ||
      (g.nota ?? null) !== (f.nota ?? null)
    );
  });
}
