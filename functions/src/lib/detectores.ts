/**
 * Detección de cambios notificables (§12, ADR-0061): funciones puras sobre el documento antes y
 * después de la escritura. Los triggers solo leen y deciden con ellas.
 */

type Doc = Record<string, unknown> | null | undefined;

/** Milisegundos de un `Timestamp` de Firestore, un `Date` o `null`. */
export function ms(valor: unknown): number | null {
  if (valor instanceof Date) return valor.getTime();
  if (valor && typeof (valor as { toMillis?: unknown }).toMillis === 'function') {
    return (valor as { toMillis: () => number }).toMillis();
  }
  return null;
}

export function lista(valor: unknown): string[] {
  return Array.isArray(valor) ? valor.filter((x): x is string => typeof x === 'string') : [];
}

const str = (d: Doc, campo: string) => (typeof d?.[campo] === 'string' ? (d[campo] as string) : '');

// ---------------------------------------------------------------------------------------
// Convocatorias: publicada, editada o cancelada → convocados y familiares
// ---------------------------------------------------------------------------------------

export function convocados(d: Doc): string[] {
  return [...new Set([...lista(d?.jugadores_uids), ...lista(d?.jugadores_externos_uids)])];
}

export interface CambiosConvocatoria {
  /** Jugadores que deben recibir «Nueva convocatoria». */
  publicada: string[];
  /** Jugadores que deben recibir «Convocatoria actualizada». */
  editada: string[];
  /** Jugadores que deben recibir «Convocatoria cancelada» (también los quitados). */
  cancelada: string[];
}

/**
 * - Al publicarse: todos los convocados.
 * - Publicada y cambia el título, el mensaje o el cierre de respuestas: los que siguen
 *   convocados. Los añadidos reciben «nueva» y los quitados, «cancelada». La fecha y el lugar
 *   los avisa el evento (cambio de última hora), y `notificacion_fallida_uids` no cuenta.
 * - Cancelada tras publicarse: todos los convocados.
 */
export function cambiosConvocatoria(antes: Doc, despues: Doc): CambiosConvocatoria {
  const vacio: CambiosConvocatoria = { publicada: [], editada: [], cancelada: [] };
  if (!despues) return vacio;
  const estadoAntes = str(antes, 'estado');
  const estado = str(despues, 'estado');
  const ahora = convocados(despues);
  if (estado === 'publicada' && estadoAntes !== 'publicada') return { ...vacio, publicada: ahora };
  if (estado === 'cancelada' && (estadoAntes === 'publicada' || estadoAntes === 'cerrada')) {
    return { ...vacio, cancelada: ahora };
  }
  if (estado !== 'publicada' || estadoAntes !== 'publicada') return vacio;
  const previos = convocados(antes);
  const nuevos = ahora.filter((j) => !previos.includes(j));
  const quitados = previos.filter((j) => !ahora.includes(j));
  const textoCambia =
    str(antes, 'titulo') !== str(despues, 'titulo') ||
    str(antes, 'mensaje') !== str(despues, 'mensaje') ||
    ms(antes?.cierre_respuestas_en) !== ms(despues.cierre_respuestas_en);
  return {
    publicada: nuevos,
    editada: textoCambia ? ahora.filter((j) => previos.includes(j)) : [],
    cancelada: quitados,
  };
}

// ---------------------------------------------------------------------------------------
// Respuestas: el jugador o su familia confirman o rechazan → entrenadores
// ---------------------------------------------------------------------------------------

/** Nuevo estado de una respuesta del jugador o su familia (no las pendientes del staff). */
export function respuestaNueva(antes: Doc, despues: Doc): 'confirmada' | 'rechazada' | null {
  const estado = str(despues, 'estado');
  if (estado !== 'confirmada' && estado !== 'rechazada') return null;
  if (!despues?.respondido_por) return null;
  return str(antes, 'estado') === estado ? null : estado;
}

// ---------------------------------------------------------------------------------------
// Eventos: cambio de última hora y cancelación (prioridad alta)
// ---------------------------------------------------------------------------------------

export function cambioEvento(antes: Doc, despues: Doc): 'cancelado' | 'cambio' | null {
  if (!antes || !despues || despues.eliminado_en) return null;
  if (str(despues, 'estado') === 'cancelado') {
    return str(antes, 'estado') === 'cancelado' ? null : 'cancelado';
  }
  const previo = ms(antes.cambio_importante_en);
  const actual = ms(despues.cambio_importante_en);
  return actual !== null && (previo === null || actual > previo) ? 'cambio' : null;
}

/**
 * Cancelado junto con otros entrenamientos de su serie (BL-11, ADR-0080): todos comparten el
 * mismo aviso, «N sesiones canceladas desde…», con el primero como referencia.
 */
export function cancelacionSerie(
  d: Doc,
): { desde_uid: string; desde_ms: number; total: number } | null {
  const c = d?.cancelacion_serie as Record<string, unknown> | null | undefined;
  if (!c || typeof c !== 'object') return null;
  const desde = ms(c.desde);
  const total = typeof c.total === 'number' ? c.total : 0;
  if (typeof c.desde_uid !== 'string' || !c.desde_uid || desde === null || total < 2) return null;
  return { desde_uid: c.desde_uid, desde_ms: desde, total };
}

// ---------------------------------------------------------------------------------------
// Partido: inicio, goles y acta cerrada → seguidores
// ---------------------------------------------------------------------------------------

export function cambiosPartido(antes: Doc, despues: Doc): { inicio: boolean; acta: boolean } {
  if (!antes || !despues) return { inicio: false, acta: false };
  return {
    inicio: str(antes, 'estado') === 'programado' && str(despues, 'estado') === 'en_curso',
    acta: antes.acta_cerrada !== true && despues.acta_cerrada === true,
  };
}

/** Gol registrado: a favor (gol propio o en propia del rival) o en contra. */
export function golDe(incidencia: Doc): 'propio' | 'rival' | null {
  if (!incidencia || incidencia.anulada === true) return null;
  const tipo = str(incidencia, 'tipo');
  const equipo = str(incidencia, 'equipo');
  if (tipo === 'gol') return equipo === 'propio' ? 'propio' : 'rival';
  if (tipo === 'gol_propia') return equipo === 'propio' ? 'rival' : 'propio';
  return null;
}

// ---------------------------------------------------------------------------------------
// Plantilla: altas y bajas de jugadores en un equipo
// ---------------------------------------------------------------------------------------

export function cambiosPlantilla(antes: Doc, despues: Doc): { altas: string[]; bajas: string[] } {
  if (!antes || !despues) return { altas: [], bajas: [] };
  const previos = lista(antes.jugadores_uids);
  const actuales = lista(despues.jugadores_uids);
  return {
    altas: actuales.filter((j) => !previos.includes(j)),
    bajas: previos.filter((j) => !actuales.includes(j)),
  };
}
