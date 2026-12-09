/**
 * Ficheros huérfanos de documentos médicos (ADR-0063, ADR-0069): cálculo puro de qué ficheros
 * de Storage sobran. Un documento se sube en dos pasos (primero el fichero, después los
 * metadatos en Firestore) y se borra en dos (primero el borrado lógico, después el fichero); si
 * la app se cierra o pierde la red entre los dos, queda un fichero que nadie ve.
 */

/** `clubs/{club}/medico/{jugador}/{documento}` (`storagePaths.documentoMedico` de la app). */
const RUTA_DOCUMENTO = /^clubs\/([^/]+)\/medico\/([^/]+)\/([^/]+)$/;

export interface FicheroStorage {
  ruta: string;
  /** Cuándo se creó el fichero (ms). */
  creadoMs: number;
}

export interface RutaDocumento {
  club: string;
  jugador: string;
  documento: string;
}

export function rutaDocumento(ruta: string): RutaDocumento | null {
  const m = RUTA_DOCUMENTO.exec(ruta);
  return m ? { club: m[1] ?? '', jugador: m[2] ?? '', documento: m[3] ?? '' } : null;
}

/** Estado de los metadatos de un documento: no existe, vigente o con borrado lógico. */
export type EstadoMetadatos = 'no_existe' | 'vigente' | 'eliminado';

/**
 * Ficheros que se pueden borrar: los de documentos médicos con más de `graciaMs` cuyos
 * metadatos no existen o están eliminados. Los vigentes y los recientes se conservan.
 */
export function ficherosHuerfanos(
  ficheros: readonly FicheroStorage[],
  metadatos: ReadonlyMap<string, EstadoMetadatos>,
  ahoraMs: number,
  graciaMs: number,
): string[] {
  return ficheros
    .filter((f) => {
      const ruta = rutaDocumento(f.ruta);
      if (!ruta || ahoraMs - f.creadoMs <= graciaMs) return false;
      return (metadatos.get(ruta.documento) ?? 'no_existe') !== 'vigente';
    })
    .map((f) => f.ruta);
}
