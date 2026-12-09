import { describe, expect, it } from 'vitest';

import type { DocumentoMedico } from '../../models';
import {
  agruparPorJugador,
  documentoAInput,
  documentoVacio,
  estadoCaducidad,
  estadoDocumentosJugador,
  extensionDe,
  formatoDe,
  nombreFichero,
  nombreSugerido,
  ordenarDocumentos,
  requiereAtencion,
  resumenAcceso,
  TAMANO_MAXIMO_BYTES,
  tamanoEnUnidades,
  TIPOS_DOCUMENTO,
  validarDocumento,
  type DocumentoInput,
} from './documentos';

const hoy = new Date(2026, 2, 10, 12);
const dia = (d: number, h = 9) => new Date(2026, 2, d, h);

const doc = (uid: string, over: Partial<DocumentoMedico> = {}): DocumentoMedico => ({
  uid,
  creado_en: null,
  creado_por: 'u',
  actualizado_en: null,
  actualizado_por: 'u',
  eliminado_en: null,
  eliminado_por: null,
  jugador_uid: 'j1',
  equipo_uid: 'eq-1',
  tipo: 'reconocimiento',
  nombre: `Documento ${uid}`,
  storage_path: `clubs/c/medico/j1/${uid}`,
  content_type: 'application/pdf',
  tamano_bytes: 1000,
  fecha_documento: dia(1),
  caduca_en: null,
  subido_por: 'p-fam',
  ...over,
});

const pdf = { uri: 'file:///a.pdf', nombre: 'a.pdf', contentType: 'application/pdf', tamano: 2048 };
const valido = (over: Partial<DocumentoInput> = {}): DocumentoInput => ({
  tipo: 'reconocimiento',
  nombre: 'Reconocimiento 2026',
  fecha_documento: dia(5),
  caduca_en: null,
  fichero: pdf,
  ...over,
});

describe('ficheros admitidos', () => {
  it('PDF o cualquier imagen; el resto no', () => {
    expect(formatoDe('application/pdf')).toBe('pdf');
    expect(formatoDe('image/jpeg')).toBe('imagen');
    expect(formatoDe('image/heic')).toBe('imagen');
    expect(formatoDe('image/svg+xml')).toBe('imagen');
    expect(formatoDe('text/plain')).toBeNull();
    expect(formatoDe('image/')).toBeNull();
    expect(formatoDe(null)).toBeNull();
    expect(formatoDe(undefined)).toBeNull();
  });

  it('extensión del fichero temporal según el tipo', () => {
    expect(extensionDe('application/pdf')).toBe('.pdf');
    expect(extensionDe('image/png')).toBe('.png');
    expect(extensionDe('image/heic')).toBe('.heic');
    expect(extensionDe('image/gif')).toBe('.jpg');
    expect(extensionDe('application/zip')).toBe('');
  });

  it('nombre del fichero temporal: sin caracteres no válidos y con su extensión', () => {
    expect(nombreFichero('Reconocimiento 2026', 'application/pdf')).toBe('Reconocimiento 2026.pdf');
    expect(nombreFichero('Seguro: 2026/27 "A"', 'image/png')).toBe('Seguro 2026 27 A.png');
    expect(nombreFichero('..oculto', 'image/jpeg')).toBe('oculto.jpg');
    expect(nombreFichero(' / ', 'application/pdf')).toBe('documento.pdf');
    expect(nombreFichero('x'.repeat(120), 'application/pdf')).toBe(`${'x'.repeat(80)}.pdf`);
  });

  it('nombre sugerido sin extensión ni guiones bajos, y recortado', () => {
    expect(nombreSugerido('reconocimiento_medico_2026.pdf')).toBe('reconocimiento medico 2026');
    expect(nombreSugerido('IMG_0001.JPEG')).toBe('IMG 0001');
    expect(nombreSugerido('sin extension')).toBe('sin extension');
    expect(nombreSugerido(`${'a'.repeat(250)}.pdf`)).toHaveLength(200);
  });

  it('tamaño en KB (hacia arriba, mínimo 1) o en MB con un decimal', () => {
    expect(tamanoEnUnidades(10)).toEqual({ valor: 1, unidad: 'KB' });
    expect(tamanoEnUnidades(1500)).toEqual({ valor: 2, unidad: 'KB' });
    expect(tamanoEnUnidades(1024 * 1024 - 1)).toEqual({ valor: 1024, unidad: 'KB' });
    expect(tamanoEnUnidades(1024 * 1024)).toEqual({ valor: 1, unidad: 'MB' });
    expect(tamanoEnUnidades(2.56 * 1024 * 1024)).toEqual({ valor: 2.6, unidad: 'MB' });
  });

  it('los tipos son los del modelo', () => {
    expect(TIPOS_DOCUMENTO).toEqual([
      'reconocimiento',
      'autorizacion',
      'informe',
      'seguro',
      'otro',
    ]);
  });
});

describe('caducidad (aviso 30 días antes)', () => {
  it('sin fecha de caducidad', () => {
    expect(estadoCaducidad(null, hoy)).toEqual({ estado: 'sin_caducidad' });
    expect(estadoCaducidad(undefined, hoy)).toEqual({ estado: 'sin_caducidad' });
  });

  it('vigente con más de 30 días; caduca pronto con 30 o menos', () => {
    expect(estadoCaducidad(new Date(2026, 3, 10), hoy)).toEqual({ estado: 'vigente', dias: 31 });
    expect(estadoCaducidad(new Date(2026, 3, 9, 23), hoy)).toEqual({
      estado: 'caduca_pronto',
      dias: 30,
    });
    expect(estadoCaducidad(dia(11), hoy)).toEqual({ estado: 'caduca_pronto', dias: 1 });
  });

  it('el día de la caducidad todavía vale; el siguiente, caducado', () => {
    expect(estadoCaducidad(dia(10, 0), hoy)).toEqual({ estado: 'caduca_pronto', dias: 0 });
    expect(estadoCaducidad(dia(9, 23), hoy)).toEqual({ estado: 'caducado', dias: 1 });
    expect(estadoCaducidad(new Date(2026, 1, 10), hoy)).toEqual({ estado: 'caducado', dias: 28 });
  });

  it('cuenta días naturales aunque cambie la hora (29 de marzo)', () => {
    expect(estadoCaducidad(new Date(2026, 3, 1), new Date(2026, 2, 28, 23))).toEqual({
      estado: 'caduca_pronto',
      dias: 4,
    });
  });

  it('el umbral se puede ajustar', () => {
    expect(estadoCaducidad(dia(20), hoy, 7)).toEqual({ estado: 'vigente', dias: 10 });
  });

  it('requieren atención los caducados y los que caducan pronto', () => {
    expect(requiereAtencion(dia(1), hoy)).toBe(true);
    expect(requiereAtencion(dia(20), hoy)).toBe(true);
    expect(requiereAtencion(new Date(2026, 6, 1), hoy)).toBe(false);
    expect(requiereAtencion(null, hoy)).toBe(false);
  });
});

describe('formulario', () => {
  it('vacío con la fecha de hoy y desde un documento existente', () => {
    expect(documentoVacio(hoy)).toEqual({
      tipo: 'reconocimiento',
      nombre: '',
      fecha_documento: hoy,
      caduca_en: null,
      fichero: null,
    });
    const d = doc('d1', { tipo: 'seguro', caduca_en: dia(30) });
    expect(documentoAInput(d)).toEqual({
      tipo: 'seguro',
      nombre: 'Documento d1',
      fecha_documento: dia(1),
      caduca_en: dia(30),
      fichero: null,
    });
    expect(documentoAInput({ ...d, caduca_en: undefined }).caduca_en).toBeNull();
  });

  it('uno nuevo correcto no tiene errores', () => {
    expect(validarDocumento(valido(), { nuevo: true, hoy })).toEqual({});
    expect(
      validarDocumento(valido({ caduca_en: dia(5), fecha_documento: dia(5) }), {
        nuevo: true,
        hoy,
      }),
    ).toEqual({});
  });

  it('nombre obligatorio y de 200 caracteres como mucho', () => {
    expect(validarDocumento(valido({ nombre: '  ' }), { nuevo: true, hoy }).nombre).toBe(
      'validation.required',
    );
    expect(validarDocumento(valido({ nombre: 'a'.repeat(201) }), { nuevo: true, hoy }).nombre).toBe(
      'validation.tooLong',
    );
  });

  it('fecha obligatoria y no futura; la caducidad no puede ser anterior', () => {
    expect(
      validarDocumento(valido({ fecha_documento: null }), { nuevo: true, hoy }).fecha_documento,
    ).toBe('validation.required');
    expect(
      validarDocumento(valido({ fecha_documento: dia(11) }), { nuevo: true, hoy }).fecha_documento,
    ).toBe('documentos.form.fechaFutura');
    expect(
      validarDocumento(valido({ fecha_documento: dia(10, 23) }), { nuevo: true, hoy })
        .fecha_documento,
    ).toBeUndefined();
    expect(validarDocumento(valido({ caduca_en: dia(4) }), { nuevo: true, hoy }).caduca_en).toBe(
      'documentos.form.caducidadAnterior',
    );
    // Sin fecha del documento, la caducidad no se compara.
    expect(
      validarDocumento(valido({ fecha_documento: null, caduca_en: dia(1) }), { nuevo: true, hoy })
        .caduca_en,
    ).toBeUndefined();
  });

  it('el fichero es obligatorio al subir: PDF o imagen de menos de 10 MB', () => {
    const errorFichero = (fichero: DocumentoInput['fichero']) =>
      validarDocumento(valido({ fichero }), { nuevo: true, hoy }).fichero;
    expect(errorFichero(null)).toBe('documentos.form.ficheroObligatorio');
    expect(errorFichero({ ...pdf, contentType: 'text/plain' })).toBe(
      'documentos.form.formatoNoValido',
    );
    expect(errorFichero({ ...pdf, tamano: 0 })).toBe('documentos.form.formatoNoValido');
    expect(errorFichero({ ...pdf, tamano: TAMANO_MAXIMO_BYTES })).toBe(
      'documentos.form.demasiadoGrande',
    );
    expect(errorFichero({ ...pdf, tamano: TAMANO_MAXIMO_BYTES - 1 })).toBeUndefined();
    expect(errorFichero({ ...pdf, contentType: 'image/jpeg' })).toBeUndefined();
  });

  it('al editar los metadatos no hace falta fichero', () => {
    expect(validarDocumento(valido({ fichero: null }), { nuevo: false, hoy })).toEqual({});
  });
});

describe('listas', () => {
  it('primero los que requieren atención; después, los más recientes y por nombre', () => {
    const lista = [
      doc('viejo', { fecha_documento: dia(1) }),
      doc('caducado', { fecha_documento: dia(1), caduca_en: dia(2) }),
      doc('b', { fecha_documento: dia(5), nombre: 'B' }),
      doc('a', { fecha_documento: dia(5), nombre: 'A' }),
      doc('pronto', { fecha_documento: dia(3), caduca_en: dia(20) }),
      doc('lejos', { fecha_documento: dia(4), caduca_en: new Date(2027, 0, 1) }),
    ];
    expect(ordenarDocumentos(lista, hoy).map((d) => d.uid)).toEqual([
      'pronto',
      'caducado',
      'a',
      'b',
      'lejos',
      'viejo',
    ]);
    // No cambia la lista de entrada.
    expect(lista[0]?.uid).toBe('viejo');
  });

  it('estado de los documentos de un jugador: el peor', () => {
    expect(estadoDocumentosJugador([], hoy)).toBe('sin_documentos');
    expect(estadoDocumentosJugador([doc('a'), doc('b', { caduca_en: dia(30) })], hoy)).toBe(
      'caduca_pronto',
    );
    expect(
      estadoDocumentosJugador(
        [doc('a', { caduca_en: dia(30) }), doc('b', { caduca_en: dia(1) })],
        hoy,
      ),
    ).toBe('caducado');
    expect(estadoDocumentosJugador([doc('a', { caduca_en: new Date(2027, 0, 1) })], hoy)).toBe(
      'al_dia',
    );
  });

  it('agrupa por jugador en el orden dado, también sin documentos', () => {
    const grupos = agruparPorJugador(
      ['j2', 'j1', 'j3'],
      [doc('a'), doc('b', { jugador_uid: 'j2' }), doc('c')],
    );
    expect(grupos.map((g) => [g.jugadorUid, g.documentos.map((d) => d.uid)])).toEqual([
      ['j2', ['b']],
      ['j1', ['a', 'c']],
      ['j3', []],
    ]);
  });

  it('resumen de la auditoría con nombres propios, de 500 caracteres como mucho', () => {
    expect(resumenAcceso('Ana Pérez', 'Reconocimiento 2026')).toBe(
      'Ana Pérez · Reconocimiento 2026',
    );
    const largo = resumenAcceso('a'.repeat(300), 'b'.repeat(300));
    expect(largo).toHaveLength(500);
    expect(largo.endsWith('…')).toBe(true);
  });
});
