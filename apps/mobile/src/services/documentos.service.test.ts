import { doc, onSnapshot, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, getMetadata, uploadBytes } from 'firebase/storage';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SERVER_TIMESTAMP } from '../../test/mocks/firebase-firestore';
import { fileSystemMock, manipulatorContext } from '../../test/mocks/libraries';
import { nextBatch, writesOf } from '../../test/utils/firestoreStore';
import { AppError } from '../domain/errors';
import {
  abrirDocumento,
  editarDocumento,
  eliminarDocumento,
  nuevoDocumentoId,
  subirDocumento,
  subscribeDocumento,
  subscribeDocumentosClub,
  subscribeDocumentosJugadores,
  type DatosDocumento,
} from './documentos.service';
import { elegirFicheroDocumento, limpiarTemporales } from './ficheros.service';

const C = 'clubs/c';
const ts = (d: Date) => Timestamp.fromDate(d);
const fecha = new Date(2026, 2, 1, 10);
const caduca = new Date(2027, 2, 1, 10);
const pdf = {
  uri: 'file:///docs/a.pdf',
  nombre: 'a.pdf',
  contentType: 'application/pdf',
  tamano: 2048,
};
const datos: DatosDocumento = {
  jugador_uid: 'p-ana',
  equipo_uid: 'eq-1',
  tipo: 'reconocimiento',
  nombre: 'Reconocimiento 2026',
  fecha_documento: fecha,
  caduca_en: null,
  subido_por: 'p-fam',
};
const documento = {
  uid: 'd1',
  nombre: 'Reconocimiento 2026',
  storage_path: 'clubs/c/medico/p-ana/d1',
  content_type: 'application/pdf',
};
const storageError = (code: string) => Object.assign(new Error(code), { code });

type Llamada = { path?: string; ref?: { path: string }; constraints?: unknown[] };
const suscripciones = () => vi.mocked(onSnapshot).mock.calls as unknown as [Llamada][];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getMetadata).mockRejectedValue(storageError('storage/object-not-found'));
});

describe('documentos: lecturas', () => {
  it('una consulta por jugador (sin repetir), filtrada por jugador y sin eliminados', () => {
    subscribeDocumentosJugadores('c', ['p-ana', 'p-leo', 'p-ana'], vi.fn(), vi.fn());
    const calls = suscripciones();
    expect(calls).toHaveLength(2);
    expect(calls[0]?.[0].ref?.path).toBe(`${C}/documentos_medicos`);
    expect(calls[0]?.[0].constraints).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'jugador_uid', op: '==', value: 'p-ana' }),
        expect.objectContaining({ field: 'eliminado_en', op: '==', value: null }),
      ]),
    );
    expect(calls[1]?.[0].constraints).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'jugador_uid', value: 'p-leo' })]),
    );
  });

  it('une las listas de cada jugador cuando han llegado todas', () => {
    const onData = vi.fn();
    subscribeDocumentosJugadores('c', ['p-ana', 'p-leo'], onData, vi.fn());
    const [ana, leo] = suscripciones().map(
      (c) => (c as unknown as [unknown, (snap: unknown) => void])[1],
    );
    const snap = (ids: string[]) => ({
      docs: ids.map((id) => ({ id, data: () => ({ jugador_uid: 'x', nombre: id }) })),
    });
    ana?.(snap(['a1']));
    expect(onData).not.toHaveBeenCalled();
    leo?.(snap(['l1', 'l2']));
    expect(onData).toHaveBeenLastCalledWith(
      [
        expect.objectContaining({ uid: 'a1' }),
        expect.objectContaining({ uid: 'l1' }),
        expect.objectContaining({ uid: 'l2' }),
      ],
      { fromCache: false },
    );
  });

  it('sin jugadores devuelve una lista vacía sin consultar', async () => {
    const onData = vi.fn();
    subscribeDocumentosJugadores('c', [], onData, vi.fn());
    await vi.waitFor(() => expect(onData).toHaveBeenCalledWith([], { fromCache: false }));
    expect(onSnapshot).not.toHaveBeenCalled();
  });

  it('el coordinador lista todo el club; un documento por su ID', () => {
    subscribeDocumentosClub('c', vi.fn(), vi.fn());
    subscribeDocumento('c', 'd1', vi.fn(), vi.fn());
    const calls = suscripciones();
    expect(calls[0]?.[0].ref?.path).toBe(`${C}/documentos_medicos`);
    expect(calls[0]?.[0].constraints).toEqual([
      expect.objectContaining({ field: 'eliminado_en', value: null }),
    ]);
    expect(calls[1]?.[0].path).toBe(`${C}/documentos_medicos/d1`);
  });

  it('el ID de un documento nuevo sale de la colección', () => {
    vi.mocked(doc).mockReturnValueOnce({
      __type: 'doc',
      path: `${C}/documentos_medicos/n1`,
      id: 'n1',
    } as never);
    expect(nuevoDocumentoId('c')).toBe('n1');
  });
});

describe('documentos: subir, editar y eliminar', () => {
  it('sube el fichero y después crea los metadatos con el mismo ID', async () => {
    await subirDocumento('c', 'u-fam', 'd9', { ...datos, caduca_en: caduca }, pdf);
    expect(uploadBytes).toHaveBeenCalledWith(
      expect.objectContaining({ fullPath: 'clubs/c/medico/p-ana/d9' }),
      new Uint8Array([1, 2, 3]),
      { contentType: 'application/pdf' },
    );
    expect(fileSystemMock.bytes).toHaveBeenCalledWith('file:///docs/a.pdf');
    const [ref, data] = vi.mocked(setDoc).mock.calls[0] ?? [];
    expect((ref as unknown as { path: string }).path).toBe(`${C}/documentos_medicos/d9`);
    expect(data).toMatchObject({
      jugador_uid: 'p-ana',
      equipo_uid: 'eq-1',
      tipo: 'reconocimiento',
      nombre: 'Reconocimiento 2026',
      storage_path: 'clubs/c/medico/p-ana/d9',
      content_type: 'application/pdf',
      tamano_bytes: 2048,
      fecha_documento: ts(fecha),
      caduca_en: ts(caduca),
      subido_por: 'p-fam',
      creado_por: 'u-fam',
    });
    expect(vi.mocked(uploadBytes).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(setDoc).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('sin caducidad guarda null', async () => {
    await subirDocumento('c', 'u-fam', 'd9', datos, pdf);
    expect(vi.mocked(setDoc).mock.calls[0]?.[1]).toMatchObject({ caduca_en: null });
  });

  it('en un reintento con el fichero ya subido no lo vuelve a subir', async () => {
    vi.mocked(getMetadata).mockResolvedValueOnce({} as never);
    await subirDocumento('c', 'u-fam', 'd9', datos, pdf);
    expect(uploadBytes).not.toHaveBeenCalled();
    expect(setDoc).toHaveBeenCalledTimes(1);
  });

  it('si no puede comprobar el fichero, no sube nada ni crea los metadatos', async () => {
    vi.mocked(getMetadata).mockRejectedValueOnce(storageError('storage/unauthorized'));
    await expect(subirDocumento('c', 'u-jug', 'd9', datos, pdf)).rejects.toMatchObject({
      code: 'permission-denied',
    });
    expect(uploadBytes).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('si falla la subida, no crea los metadatos', async () => {
    vi.mocked(uploadBytes).mockRejectedValueOnce(storageError('storage/retry-limit-exceeded'));
    await expect(subirDocumento('c', 'u-fam', 'd9', datos, pdf)).rejects.toMatchObject({
      code: 'network',
    });
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('edita solo los metadatos', async () => {
    await editarDocumento('c', 'u-coord', 'd1', {
      tipo: 'seguro',
      nombre: 'Seguro',
      fecha_documento: fecha,
      caduca_en: null,
    });
    const [ref, data] = vi.mocked(updateDoc).mock.calls[0] ?? [];
    expect((ref as unknown as { path: string }).path).toBe(`${C}/documentos_medicos/d1`);
    expect(data).toEqual({
      tipo: 'seguro',
      nombre: 'Seguro',
      fecha_documento: ts(fecha),
      caduca_en: null,
      actualizado_en: SERVER_TIMESTAMP,
      actualizado_por: 'u-coord',
    });
  });

  it('elimina: primero el borrado lógico y después el fichero', async () => {
    await eliminarDocumento('c', 'u-coord', documento);
    expect(vi.mocked(updateDoc).mock.calls[0]?.[1]).toMatchObject({
      eliminado_en: SERVER_TIMESTAMP,
      eliminado_por: 'u-coord',
    });
    expect(deleteObject).toHaveBeenCalledWith(
      expect.objectContaining({ fullPath: 'clubs/c/medico/p-ana/d1' }),
    );
    expect(vi.mocked(updateDoc).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(deleteObject).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('un fichero que ya no existe no es un error; otro fallo, sí', async () => {
    vi.mocked(deleteObject).mockRejectedValueOnce(storageError('storage/object-not-found'));
    await expect(eliminarDocumento('c', 'u-coord', documento)).resolves.toBeUndefined();
    vi.mocked(deleteObject).mockRejectedValueOnce(storageError('storage/unauthorized'));
    await expect(eliminarDocumento('c', 'u-coord', documento)).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });
});

describe('documentos: ver y descargar', () => {
  it('ver: registra el acceso, descarga a un temporal y abre el visor del sistema', async () => {
    const batch = nextBatch();
    fileSystemMock.carpetas.add('file:///cache/documentos');
    const r = await abrirDocumento('c', 'u-fam', documento, 'ver', 'Ana · Reconocimiento 2026');
    expect(r).toBe('visor');
    const w = writesOf(batch);
    expect(w[`set:${C}/auditoria`]).toEqual({
      actor_uid: 'u-fam',
      accion: 'acceso_documento',
      entidad: 'documento_medico',
      entidad_uid: 'd1',
      resumen: 'Ana · Reconocimiento 2026',
      timestamp: SERVER_TIMESTAMP,
    });
    expect(batch.commit).toHaveBeenCalled();
    expect(getDownloadURL).toHaveBeenCalledWith(
      expect.objectContaining({ fullPath: 'clubs/c/medico/p-ana/d1' }),
    );
    // La carpeta temporal se vacía antes de descargar.
    expect(fileSystemMock.carpetasBorradas).toEqual(['file:///cache/documentos']);
    const [url, destino, opciones] = vi.mocked(File.downloadFileAsync).mock.calls[0] ?? [];
    expect(url).toBe('https://storage.test/fichero');
    expect((destino as File).uri).toBe('file:///cache/documentos/Reconocimiento 2026.pdf');
    expect(opciones).toEqual({ idempotent: true });
    expect(fileSystemMock.preview).toHaveBeenCalledWith(
      'file:///cache/documentos/Reconocimiento 2026.pdf',
      { title: 'Reconocimiento 2026', mimeType: 'application/pdf' },
    );
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it('ver: si ninguna app lo abre, ofrece compartirlo', async () => {
    nextBatch();
    fileSystemMock.canPreview.mockResolvedValueOnce(false);
    const r = await abrirDocumento('c', 'u-fam', documento, 'ver', 'Ana · Doc');
    expect(r).toBe('compartir');
    expect(fileSystemMock.preview).not.toHaveBeenCalled();
    expect(Sharing.shareAsync).toHaveBeenCalled();
  });

  it('descargar: registra la descarga y abre la hoja de compartir', async () => {
    const batch = nextBatch();
    const r = await abrirDocumento(
      'c',
      'u-coach',
      { ...documento, content_type: 'image/jpeg', nombre: 'Foto' },
      'descargar',
      'Ana · Foto',
    );
    expect(r).toBe('compartir');
    expect(writesOf(batch)[`set:${C}/auditoria`]).toMatchObject({
      actor_uid: 'u-coach',
      accion: 'descarga_documento',
    });
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/documentos/Foto.jpg', {
      mimeType: 'image/jpeg',
      dialogTitle: 'Foto',
    });
    expect(fileSystemMock.preview).not.toHaveBeenCalled();
  });

  it('descargar un PDF lo comparte con su UTI', async () => {
    nextBatch();
    await abrirDocumento('c', 'u-coach', documento, 'descargar', 'Ana · Doc');
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      'file:///cache/documentos/Reconocimiento 2026.pdf',
      { mimeType: 'application/pdf', dialogTitle: 'Reconocimiento 2026', UTI: 'com.adobe.pdf' },
    );
  });

  it('si no se puede registrar el acceso, no se abre', async () => {
    const batch = nextBatch();
    batch.commit.mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'permission-denied' }),
    );
    await expect(abrirDocumento('c', 'u-out', documento, 'ver', 'Ana · Doc')).rejects.toMatchObject(
      { code: 'permission-denied' },
    );
    expect(File.downloadFileAsync).not.toHaveBeenCalled();
    expect(fileSystemMock.preview).not.toHaveBeenCalled();
  });

  it('un fallo de la descarga es un error de red', async () => {
    nextBatch();
    vi.mocked(File.downloadFileAsync).mockRejectedValueOnce(new Error('UnableToDownload'));
    const error = await abrirDocumento('c', 'u-fam', documento, 'ver', 'x').catch((e) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'network', messageKey: 'documentos.errores.descarga' });
  });

  it('sin hoja de compartir disponible avisa', async () => {
    nextBatch();
    vi.mocked(Sharing.isAvailableAsync).mockResolvedValueOnce(false);
    await expect(abrirDocumento('c', 'u-fam', documento, 'descargar', 'x')).rejects.toMatchObject({
      code: 'config',
      messageKey: 'documentos.errores.noDisponible',
    });
  });

  it('limpiar los temporales sin carpeta no hace nada', () => {
    limpiarTemporales();
    expect(fileSystemMock.carpetasBorradas).toEqual([]);
  });
});

describe('ficheros: elegir foto o PDF', () => {
  it('cámara: pide permiso, reduce la foto a 2048 px y la guarda en JPEG', async () => {
    fileSystemMock.tamanos.set('file:///comprimida.jpg', 350_000);
    const r = await elegirFicheroDocumento('camara');
    expect(ImagePicker.requestCameraPermissionsAsync).toHaveBeenCalled();
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith({
      mediaTypes: ['images'],
      quality: 1,
    });
    expect(manipulatorContext.resize).toHaveBeenCalledWith({ width: 2048 });
    expect(r).toEqual({
      status: 'elegido',
      fichero: {
        uri: 'file:///comprimida.jpg',
        nombre: 'foto.jpg',
        contentType: 'image/jpeg',
        tamano: 350_000,
      },
    });
  });

  it('galería: una foto pequeña no se amplía y conserva su nombre', async () => {
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///g.jpg', width: 1200, height: 900, fileName: 'seguro.jpg' }],
    } as never);
    const r = await elegirFicheroDocumento('galeria');
    expect(ImagePicker.requestMediaLibraryPermissionsAsync).toHaveBeenCalled();
    expect(manipulatorContext.resize).not.toHaveBeenCalled();
    expect(r).toMatchObject({ status: 'elegido', fichero: { nombre: 'seguro.jpg' } });
  });

  it('sin permiso o cancelado', async () => {
    vi.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValueOnce({
      granted: false,
    } as never);
    expect(await elegirFicheroDocumento('camara')).toEqual({ status: 'denegado' });
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: true,
      assets: null,
    } as never);
    expect(await elegirFicheroDocumento('galeria')).toEqual({ status: 'cancelado' });
  });

  it('PDF con el selector de ficheros', async () => {
    const r = await elegirFicheroDocumento('pdf');
    expect(File.pickFileAsync).toHaveBeenCalledWith({ mimeTypes: ['application/pdf'] });
    expect(r).toEqual({
      status: 'elegido',
      fichero: {
        uri: 'file:///docs/informe_medico.pdf',
        nombre: 'informe_medico.pdf',
        contentType: 'application/pdf',
        tamano: 1024,
      },
    });
    vi.mocked(File.pickFileAsync).mockResolvedValueOnce({ canceled: true, result: null } as never);
    expect(await elegirFicheroDocumento('pdf')).toEqual({ status: 'cancelado' });
  });
});
