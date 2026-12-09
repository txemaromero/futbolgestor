import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';

import { nombreFichero, type FicheroElegido } from '../domain/documentos/documentos';
import { AppError } from '../domain/errors';

/**
 * Ficheros locales de los documentos médicos (§8.10, ADR-0063):
 * - elegir una foto (cámara o galería, reducida a 2048 px) o un PDF;
 * - descargar a una carpeta temporal de la caché, abrir con el visor del sistema (Quick Look en
 *   iOS, `ACTION_VIEW` en Android) o compartir. Nada se guarda: la carpeta se vacía antes de
 *   cada apertura y al salir de la pantalla.
 */

export type OrigenFichero = 'camara' | 'galeria' | 'pdf';

export type EleccionFichero =
  { status: 'elegido'; fichero: FicheroElegido } | { status: 'cancelado' } | { status: 'denegado' };

/** Ancho máximo de las fotos de documentos: legibles y por debajo de los 10 MB. */
export const ANCHO_MAXIMO_FOTO = 2048;
const CARPETA_TEMPORAL = 'documentos';

async function elegirFoto(origen: 'camara' | 'galeria'): Promise<EleccionFichero> {
  const permiso =
    origen === 'camara'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permiso.granted) return { status: 'denegado' };
  const opciones: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const resultado =
    origen === 'camara'
      ? await ImagePicker.launchCameraAsync(opciones)
      : await ImagePicker.launchImageLibraryAsync(opciones);
  const asset = resultado.canceled ? undefined : resultado.assets[0];
  if (!asset) return { status: 'cancelado' };

  const contexto = ImageManipulator.manipulate(asset.uri);
  if (!asset.width || asset.width > ANCHO_MAXIMO_FOTO) {
    contexto.resize({ width: ANCHO_MAXIMO_FOTO });
  }
  const imagen = await contexto.renderAsync();
  const guardada = await imagen.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return {
    status: 'elegido',
    fichero: {
      uri: guardada.uri,
      nombre: asset.fileName ?? 'foto.jpg',
      contentType: 'image/jpeg',
      tamano: new File(guardada.uri).size,
    },
  };
}

async function elegirPdf(): Promise<EleccionFichero> {
  const resultado = await File.pickFileAsync({ mimeTypes: ['application/pdf'] });
  if (resultado.canceled) return { status: 'cancelado' };
  const f = resultado.result;
  return {
    status: 'elegido',
    fichero: {
      uri: f.uri,
      nombre: f.name,
      contentType: f.type || 'application/pdf',
      tamano: f.size,
    },
  };
}

/** Cámara, galería o PDF. */
export function elegirFicheroDocumento(origen: OrigenFichero): Promise<EleccionFichero> {
  return origen === 'pdf' ? elegirPdf() : elegirFoto(origen);
}

/** Contenido del fichero elegido para subirlo a Storage. */
export function leerFichero(uri: string): Promise<Uint8Array> {
  return new File(uri).bytes();
}

function carpetaTemporal(): Directory {
  return new Directory(Paths.cache, CARPETA_TEMPORAL);
}

/** Vacía la carpeta temporal de los documentos (si no existe, no hace nada). */
export function limpiarTemporales(): void {
  try {
    const carpeta = carpetaTemporal();
    if (carpeta.exists) carpeta.delete();
  } catch {
    // La caché la gestiona el sistema: si no se puede borrar ahora, se intenta en la próxima.
  }
}

/** Descarga `url` a la carpeta temporal con el nombre del documento y su extensión. */
export async function descargarTemporal(
  url: string,
  nombre: string,
  contentType: string,
): Promise<File> {
  limpiarTemporales();
  const carpeta = carpetaTemporal();
  carpeta.create({ intermediates: true, idempotent: true });
  const destino = new File(carpeta, nombreFichero(nombre, contentType));
  try {
    return await File.downloadFileAsync(url, destino, { idempotent: true });
  } catch (error) {
    throw new AppError('network', 'documentos.errores.descarga', error);
  }
}

/** Hoja de compartir del sistema (guardar en Archivos, Drive, enviar…). */
/**
 * Escribe un texto en un fichero temporal (en la carpeta que se vacía al salir) y abre la hoja
 * de compartir: exportar mis datos (§14).
 */
export async function compartirTexto(
  nombre: string,
  texto: string,
  contentType: string,
  titulo: string,
): Promise<void> {
  limpiarTemporales();
  const carpeta = carpetaTemporal();
  carpeta.create({ intermediates: true, idempotent: true });
  const fichero = new File(carpeta, nombre);
  fichero.create({ overwrite: true });
  await fichero.write(texto);
  await compartirFichero(fichero, contentType, titulo);
}

export async function compartirFichero(
  fichero: File,
  contentType: string,
  titulo: string,
): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new AppError('config', 'documentos.errores.noDisponible');
  }
  await Sharing.shareAsync(fichero.uri, {
    mimeType: contentType,
    dialogTitle: titulo,
    ...(contentType === 'application/pdf' ? { UTI: 'com.adobe.pdf' } : {}),
  });
}

/**
 * Abre el fichero con el visor del sistema; si ninguna app puede abrirlo, ofrece compartirlo.
 */
export async function abrirConVisor(
  fichero: File,
  contentType: string,
  titulo: string,
): Promise<'visor' | 'compartir'> {
  if (await fichero.canPreview({ mimeType: contentType })) {
    await fichero.preview({ title: titulo, mimeType: contentType });
    return 'visor';
  }
  await compartirFichero(fichero, contentType, titulo);
  return 'compartir';
}
