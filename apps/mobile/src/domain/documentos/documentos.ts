import type { DocumentoMedico, TipoDocumentoMedico } from '../../models';
import type { FieldErrors } from '../auth/validation';
import { thresholds } from '../config/thresholds';
import { inicioDelDia } from '../intervalos';

/**
 * Documentos médicos (§8.10, RF-012): tipos, ficheros admitidos (PDF o imagen de menos de
 * 10 MB, como las reglas de Storage), caducidad con aviso 30 días antes, formulario y orden
 * de las listas.
 */

export const TIPOS_DOCUMENTO: readonly TipoDocumentoMedico[] = [
  'reconocimiento',
  'autorizacion',
  'informe',
  'seguro',
  'otro',
];

/** Las reglas de Storage exigen menos de 10 MB y las de Firestore, entre 1 byte y 10 MB. */
export const TAMANO_MAXIMO_BYTES = 10 * 1024 * 1024;
export const MAX_NOMBRE_DOCUMENTO = 200;

export type FormatoDocumento = 'pdf' | 'imagen';

export function formatoDe(contentType: string | null | undefined): FormatoDocumento | null {
  if (contentType === 'application/pdf') return 'pdf';
  return contentType && /^image\/[\w.+-]+$/.test(contentType) ? 'imagen' : null;
}

const EXTENSIONES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/heic': '.heic',
  'image/webp': '.webp',
};

/** Extensión del fichero temporal con el que se abre (el visor del sistema la necesita). */
export function extensionDe(contentType: string): string {
  return EXTENSIONES[contentType] ?? (formatoDe(contentType) === 'imagen' ? '.jpg' : '');
}

/**
 * Nombre del fichero temporal con el que se abre o se comparte: el del documento, sin los
 * caracteres que no admiten los sistemas de ficheros, con 80 caracteres como mucho y su
 * extensión.
 */
export function nombreFichero(nombre: string, contentType: string): string {
  const base =
    nombre
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+/, '')
      .slice(0, 80)
      .trim() || 'documento';
  return `${base}${extensionDe(contentType)}`;
}

/** Fichero elegido en el dispositivo (cámara, galería o PDF). */
export interface FicheroElegido {
  uri: string;
  nombre: string;
  contentType: string;
  tamano: number;
}

/** Nombre propuesto a partir del fichero: sin extensión ni guiones bajos. */
export function nombreSugerido(nombreFichero: string): string {
  return nombreFichero
    .replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .replace(/[_]+/g, ' ')
    .trim()
    .slice(0, MAX_NOMBRE_DOCUMENTO);
}

/** Tamaño para mostrar: KB por debajo de 1 MB (redondeado hacia arriba) y MB con un decimal. */
export function tamanoEnUnidades(bytes: number): { valor: number; unidad: 'KB' | 'MB' } {
  if (bytes < 1024 * 1024) return { valor: Math.max(1, Math.ceil(bytes / 1024)), unidad: 'KB' };
  return { valor: Math.round((bytes / (1024 * 1024)) * 10) / 10, unidad: 'MB' };
}

// ---------------------------------------------------------------------------------------
// Caducidad
// ---------------------------------------------------------------------------------------

export type EstadoCaducidad =
  | { estado: 'sin_caducidad' }
  | { estado: 'vigente'; dias: number }
  | { estado: 'caduca_pronto'; dias: number }
  | { estado: 'caducado'; dias: number };

/**
 * Días naturales hasta la caducidad. Caduca pronto si quedan 30 días o menos (el día de la
 * caducidad, 0, todavía vale); caducado desde el día siguiente (`dias` = días desde entonces).
 */
export function estadoCaducidad(
  caducaEn: Date | null | undefined,
  hoy: Date,
  diasAviso: number = thresholds.documentos.diasAvisoCaducidad,
): EstadoCaducidad {
  if (!caducaEn) return { estado: 'sin_caducidad' };
  const dias = Math.round(
    (inicioDelDia(caducaEn).getTime() - inicioDelDia(hoy).getTime()) / 86_400_000,
  );
  if (dias < 0) return { estado: 'caducado', dias: -dias };
  return dias <= diasAviso ? { estado: 'caduca_pronto', dias } : { estado: 'vigente', dias };
}

/** Necesita atención: caducado o a punto de caducar. */
export function requiereAtencion(caducaEn: Date | null | undefined, hoy: Date): boolean {
  const { estado } = estadoCaducidad(caducaEn, hoy);
  return estado === 'caducado' || estado === 'caduca_pronto';
}

// ---------------------------------------------------------------------------------------
// Formulario
// ---------------------------------------------------------------------------------------

export interface DocumentoInput {
  tipo: TipoDocumentoMedico;
  nombre: string;
  fecha_documento: Date | null;
  caduca_en: Date | null;
  /** Solo al subir uno nuevo: los metadatos se editan sin cambiar el fichero. */
  fichero: FicheroElegido | null;
}

export type DocumentoField = keyof DocumentoInput;

export function documentoVacio(hoy: Date): DocumentoInput {
  return {
    tipo: 'reconocimiento',
    nombre: '',
    fecha_documento: hoy,
    caduca_en: null,
    fichero: null,
  };
}

export function documentoAInput(d: DocumentoMedico): DocumentoInput {
  return {
    tipo: d.tipo,
    nombre: d.nombre,
    fecha_documento: d.fecha_documento,
    caduca_en: d.caduca_en ?? null,
    fichero: null,
  };
}

export function validarDocumento(
  input: DocumentoInput,
  opciones: { nuevo: boolean; hoy: Date },
): FieldErrors<DocumentoField> {
  const errores: FieldErrors<DocumentoField> = {};
  const nombre = input.nombre.trim();
  if (!nombre) errores.nombre = 'validation.required';
  else if (nombre.length > MAX_NOMBRE_DOCUMENTO) errores.nombre = 'validation.tooLong';
  if (!input.fecha_documento) errores.fecha_documento = 'validation.required';
  else if (inicioDelDia(input.fecha_documento) > inicioDelDia(opciones.hoy)) {
    errores.fecha_documento = 'documentos.form.fechaFutura';
  }
  if (
    input.caduca_en &&
    input.fecha_documento &&
    inicioDelDia(input.caduca_en) < inicioDelDia(input.fecha_documento)
  ) {
    errores.caduca_en = 'documentos.form.caducidadAnterior';
  }
  if (opciones.nuevo) {
    const f = input.fichero;
    if (!f) errores.fichero = 'documentos.form.ficheroObligatorio';
    else if (!formatoDe(f.contentType) || f.tamano < 1) {
      errores.fichero = 'documentos.form.formatoNoValido';
    } else if (f.tamano >= TAMANO_MAXIMO_BYTES) errores.fichero = 'documentos.form.demasiadoGrande';
  }
  return errores;
}

// ---------------------------------------------------------------------------------------
// Listas y auditoría
// ---------------------------------------------------------------------------------------

/** Los que requieren atención primero (caducados y a punto de caducar); después, los más recientes. */
export function ordenarDocumentos<
  T extends Pick<DocumentoMedico, 'fecha_documento' | 'caduca_en' | 'nombre'>,
>(documentos: readonly T[], hoy: Date): T[] {
  return [...documentos].sort(
    (a, b) =>
      Number(requiereAtencion(b.caduca_en, hoy)) - Number(requiereAtencion(a.caduca_en, hoy)) ||
      b.fecha_documento.getTime() - a.fecha_documento.getTime() ||
      a.nombre.localeCompare(b.nombre),
  );
}

export type EstadoDocumentosJugador = 'sin_documentos' | 'al_dia' | 'caduca_pronto' | 'caducado';

/** Estado de los documentos de un jugador: el peor de todos (caducado > caduca pronto). */
export function estadoDocumentosJugador(
  documentos: readonly Pick<DocumentoMedico, 'caduca_en'>[],
  hoy: Date,
): EstadoDocumentosJugador {
  if (documentos.length === 0) return 'sin_documentos';
  const estados = documentos.map((d) => estadoCaducidad(d.caduca_en, hoy).estado);
  if (estados.includes('caducado')) return 'caducado';
  return estados.includes('caduca_pronto') ? 'caduca_pronto' : 'al_dia';
}

/** Documentos por jugador, en el orden dado (también los que no tienen ninguno). */
export function agruparPorJugador<T extends Pick<DocumentoMedico, 'jugador_uid'>>(
  jugadores: readonly string[],
  documentos: readonly T[],
): { jugadorUid: string; documentos: T[] }[] {
  return jugadores.map((jugadorUid) => ({
    jugadorUid,
    documentos: documentos.filter((d) => d.jugador_uid === jugadorUid),
  }));
}

export type ModoAcceso = 'ver' | 'descargar';

/** Resumen del registro de auditoría: nombres propios, sin textos traducibles. */
export function resumenAcceso(jugador: string, documento: string): string {
  const texto = `${jugador} · ${documento}`;
  return texto.length > 500 ? `${texto.slice(0, 499)}…` : texto;
}
