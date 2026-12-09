/**
 * Documentos médicos de prueba (Fase 10), coherentes con `coordinadorDatos.ts` (Ana, Luis y
 * Marta) y `eventosDatos.ts` (HOY = martes 10-mar-2026). `documentosServiceMock` y
 * `ficherosServiceMock` sustituyen a sus servicios.
 */
import { vi } from 'vitest';

import type { FicheroElegido } from '../../src/domain/documentos/documentos';
import type { DocumentoMedico } from '../../src/models';

const audit = {
  creado_en: new Date(2026, 1, 1),
  creado_por: 'u-fam',
  actualizado_en: new Date(2026, 1, 1),
  actualizado_por: 'u-fam',
  eliminado_en: null,
  eliminado_por: null,
};

function documento(
  uid: string,
  jugador: string,
  extra: Partial<DocumentoMedico> = {},
): DocumentoMedico {
  return {
    ...audit,
    uid,
    jugador_uid: jugador,
    equipo_uid: 'eq-1',
    tipo: 'reconocimiento',
    nombre: `Documento ${uid}`,
    storage_path: `clubs/club-a/medico/${jugador}/${uid}`,
    content_type: 'application/pdf',
    tamano_bytes: 250_000,
    fecha_documento: new Date(2026, 0, 15),
    caduca_en: null,
    subido_por: 'p-fam',
    ...extra,
  };
}

function base() {
  return {
    lista: [
      documento('d-ana-1', 'p-ana', {
        nombre: 'Reconocimiento 2026',
        fecha_documento: new Date(2026, 1, 20),
        caduca_en: new Date(2026, 2, 25),
      }),
      documento('d-ana-2', 'p-ana', {
        tipo: 'seguro',
        nombre: 'Seguro deportivo',
        content_type: 'image/jpeg',
        tamano_bytes: 2.5 * 1024 * 1024,
        fecha_documento: new Date(2026, 2, 1),
      }),
      documento('d-ana-3', 'p-ana', {
        tipo: 'autorizacion',
        nombre: 'Autorización del torneo',
        fecha_documento: new Date(2025, 8, 1),
        caduca_en: new Date(2026, 2, 1),
      }),
      documento('d-luis-1', 'p-luis', {
        tipo: 'informe',
        nombre: 'Informe del fisio',
        caduca_en: new Date(2027, 0, 1),
      }),
    ],
    siguienteId: 0,
  };
}

export const docDatos = base();

export function resetDocumentos(): void {
  Object.assign(docDatos, base());
}

export const fotoElegida: FicheroElegido = {
  uri: 'file:///cache/foto.jpg',
  nombre: 'foto.jpg',
  contentType: 'image/jpeg',
  tamano: 512_000,
};

const despues = <T>(valor: () => T, onData: (v: T) => void) => {
  const timer = setTimeout(() => onData(valor()), 0);
  return () => clearTimeout(timer);
};

export const documentosServiceMock = {
  subscribeDocumentosJugadores: vi.fn(
    (_c: string, jugadores: string[], onData: (d: DocumentoMedico[]) => void) =>
      despues(() => docDatos.lista.filter((d) => jugadores.includes(d.jugador_uid)), onData),
  ),
  subscribeDocumentosClub: vi.fn((_c: string, onData: (d: DocumentoMedico[]) => void) =>
    despues(() => docDatos.lista, onData),
  ),
  subscribeDocumento: vi.fn((_c: string, id: string, onData: (d: DocumentoMedico | null) => void) =>
    despues(() => docDatos.lista.find((d) => d.uid === id) ?? null, onData),
  ),
  nuevoDocumentoId: vi.fn(() => `nuevo-${++docDatos.siguienteId}`),
  subirDocumento: vi.fn(async () => undefined),
  editarDocumento: vi.fn(async () => undefined),
  eliminarDocumento: vi.fn(async () => undefined),
  abrirDocumento: vi.fn(async (): Promise<'visor' | 'compartir'> => 'visor'),
};

export const ficherosServiceMock = {
  elegirFicheroDocumento: vi.fn(async () => ({
    status: 'elegido' as 'elegido' | 'cancelado' | 'denegado',
    fichero: fotoElegida,
  })),
  limpiarTemporales: vi.fn(),
};
