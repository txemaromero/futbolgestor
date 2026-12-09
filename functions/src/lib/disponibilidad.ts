/**
 * Disponibilidad de un jugador (BL-14, ADR-0083): un resumen mínimo de su salud que puede leer
 * el staff de cualquier equipo, para avisar al convocarlo como externo. Solo dice si tiene una
 * lesión activa: ni la zona, ni la gravedad, ni las notas.
 *
 * Lesión activa = una incidencia de tipo `lesion`, sin alta y no borrada: el mismo criterio que
 * la app (`lesionadosActivos` en `apps/mobile/src/domain/eventos/conflictos.ts`).
 */

type Doc = Record<string, unknown>;

export function hayLesionActiva(incidencias: readonly Doc[]): boolean {
  return incidencias.some((d) => !d.eliminado_en && d.tipo === 'lesion' && d.estado !== 'alta');
}

/** Jugadores cuya disponibilidad puede cambiar con una escritura de `salud`. */
export function jugadoresAfectados(antes: Doc | undefined, despues: Doc | undefined): string[] {
  const uids = [antes?.jugador_uid, despues?.jugador_uid].filter(
    (j): j is string => typeof j === 'string' && j.length > 0,
  );
  return [...new Set(uids)];
}
