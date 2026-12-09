import { collection, doc, where, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { deleteObject, getDownloadURL, getMetadata, ref, uploadBytes } from 'firebase/storage';

import type { FicheroElegido, ModoAcceso } from '../domain/documentos/documentos';
import type { AppError } from '../domain/errors';
import { getDb, getStorageInstance } from '../firebase';
import type { DocumentoMedico, TipoDocumentoMedico } from '../models';
import { writeAudit } from './auditoria.service';
import { withFirebaseErrors } from './errors';
import {
  createDoc,
  softDelete,
  subscribeEntities,
  subscribeEntity,
  unirSuscripciones,
  updateFields,
} from './firestore-base.service';
import {
  abrirConVisor,
  compartirFichero,
  descargarTemporal,
  leerFichero,
} from './ficheros.service';
import { paths, storagePaths } from './paths';

/**
 * Documentos médicos (§8.10, RF-012, ADR-0063): metadatos en `documentos_medicos` y fichero en
 * `clubs/{c}/medico/{jugador}/{id}`. Las reglas autorizan las lecturas por jugador (una
 * consulta por igualdad para cada uno) salvo al coordinador, que lista todo el club.
 */

const notFound = (error: unknown) =>
  (error as { code?: unknown })?.code === 'storage/object-not-found';

/** Documentos de unos jugadores (jugador, familia y entrenador): una consulta por jugador. */
export function subscribeDocumentosJugadores(
  clubId: string,
  jugadores: readonly string[],
  onData: (documentos: DocumentoMedico[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return unirSuscripciones<DocumentoMedico>(
    jugadores,
    (jugador, cb) =>
      subscribeEntities<DocumentoMedico>(
        paths.documentosMedicos(clubId),
        [where('jugador_uid', '==', jugador)],
        cb,
        onError,
      ),
    onData,
  );
}

/** Todos los documentos del club (solo el coordinador). */
export function subscribeDocumentosClub(
  clubId: string,
  onData: (documentos: DocumentoMedico[]) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntities<DocumentoMedico>(paths.documentosMedicos(clubId), [], onData, onError);
}

export function subscribeDocumento(
  clubId: string,
  documentoId: string,
  onData: (documento: DocumentoMedico | null) => void,
  onError: (error: AppError) => void,
): Unsubscribe {
  return subscribeEntity<DocumentoMedico>(
    `${paths.documentosMedicos(clubId)}/${documentoId}`,
    onData,
    onError,
  );
}

/** ID de un documento nuevo: lo fija el formulario para que los reintentos sean idempotentes. */
export function nuevoDocumentoId(clubId: string): string {
  return doc(collection(getDb(), paths.documentosMedicos(clubId))).id;
}

export interface DatosDocumento {
  jugador_uid: string;
  equipo_uid: string | null;
  tipo: TipoDocumentoMedico;
  nombre: string;
  fecha_documento: Date;
  caduca_en: Date | null;
  /** persona_uid de quien lo sube. */
  subido_por: string;
}

/**
 * Sube el fichero y después crea los metadatos con el mismo ID. Si el fichero ya está (un
 * reintento tras un fallo al crear los metadatos), no se vuelve a subir: las reglas de Storage
 * no dejan sobrescribirlo.
 */
export async function subirDocumento(
  clubId: string,
  actorUid: string,
  documentoId: string,
  datos: DatosDocumento,
  fichero: FicheroElegido,
): Promise<void> {
  const ruta = storagePaths.documentoMedico(clubId, datos.jugador_uid, documentoId);
  await withFirebaseErrors(async () => {
    const destino = ref(getStorageInstance(), ruta);
    const subido = await getMetadata(destino).then(
      () => true,
      (error: unknown) => {
        if (notFound(error)) return false;
        throw error;
      },
    );
    if (!subido) {
      await uploadBytes(destino, await leerFichero(fichero.uri), {
        contentType: fichero.contentType,
      });
    }
  });
  await createDoc<DocumentoMedico>(
    paths.documentosMedicos(clubId),
    {
      ...datos,
      storage_path: ruta,
      content_type: fichero.contentType,
      tamano_bytes: fichero.tamano,
    },
    actorUid,
    documentoId,
  );
}

export interface CambiosDocumento {
  tipo: TipoDocumentoMedico;
  nombre: string;
  fecha_documento: Date;
  caduca_en: Date | null;
}

/** Metadatos (coordinador): el fichero, el jugador y quién lo subió no cambian. */
export async function editarDocumento(
  clubId: string,
  actorUid: string,
  documentoId: string,
  cambios: CambiosDocumento,
): Promise<void> {
  await updateFields(`${paths.documentosMedicos(clubId)}/${documentoId}`, cambios, actorUid);
}

/** Borrado lógico de los metadatos y, después, borrado real del fichero (coordinador). */
export async function eliminarDocumento(
  clubId: string,
  actorUid: string,
  documento: Pick<DocumentoMedico, 'uid' | 'storage_path'>,
): Promise<void> {
  await softDelete(`${paths.documentosMedicos(clubId)}/${documento.uid}`, actorUid);
  await withFirebaseErrors(async () => {
    try {
      await deleteObject(ref(getStorageInstance(), documento.storage_path));
    } catch (error) {
      if (!notFound(error)) throw error;
    }
  });
}

const ACCION: Record<ModoAcceso, 'acceso_documento' | 'descarga_documento'> = {
  ver: 'acceso_documento',
  descargar: 'descarga_documento',
};

/** Registro de auditoría del acceso, a nombre de quien accede. */
export async function registrarAcceso(
  clubId: string,
  actorUid: string,
  documentoId: string,
  modo: ModoAcceso,
  resumen: string,
): Promise<void> {
  const batch = writeBatch(getDb());
  writeAudit(batch, clubId, actorUid, {
    accion: ACCION[modo],
    entidad: 'documento_medico',
    entidad_uid: documentoId,
    resumen,
  });
  await withFirebaseErrors(() => batch.commit());
}

/**
 * Ver o descargar: registra el acceso y genera la URL a la vez (si el registro falla, no se
 * abre), descarga a un temporal y abre el visor del sistema o la hoja de compartir.
 */
export async function abrirDocumento(
  clubId: string,
  actorUid: string,
  documento: Pick<DocumentoMedico, 'uid' | 'nombre' | 'storage_path' | 'content_type'>,
  modo: ModoAcceso,
  resumen: string,
): Promise<'visor' | 'compartir'> {
  const [, url] = await Promise.all([
    registrarAcceso(clubId, actorUid, documento.uid, modo, resumen),
    withFirebaseErrors(() => getDownloadURL(ref(getStorageInstance(), documento.storage_path))),
  ]);
  const fichero = await descargarTemporal(url, documento.nombre, documento.content_type);
  if (modo === 'ver') return abrirConVisor(fichero, documento.content_type, documento.nombre);
  await compartirFichero(fichero, documento.content_type, documento.nombre);
  return 'compartir';
}
