import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';

import { SERVER_TIMESTAMP } from '../../test/mocks/firebase-firestore';
import { fromFirestore, fromFirestoreValue, toFirestore } from './firestore-mappers';

describe('modelo → Firestore', () => {
  it('convierte Date en Timestamp a cualquier profundidad y elimina undefined', () => {
    const fecha = new Date('2026-12-01T18:00:00Z');
    const out = toFirestore({
      fecha_inicio: fecha,
      titulo: undefined,
      reloj: { parte_iniciada_en: fecha, segundos_pausados: 0, pausado_desde: undefined },
      molestias: [{ zona: 'rodilla', desde: fecha }],
      nulo: null,
    });
    expect(out.fecha_inicio).toBeInstanceOf(Timestamp);
    expect((out.fecha_inicio as Timestamp).toDate().toISOString()).toBe(fecha.toISOString());
    expect('titulo' in out).toBe(false);
    expect(out.reloj).toEqual({ parte_iniciada_en: expect.any(Timestamp), segundos_pausados: 0 });
    expect((out.molestias as { desde: unknown }[])[0]?.desde).toBeInstanceOf(Timestamp);
    expect(out.nulo).toBeNull();
  });

  it('respeta los sentinels (serverTimestamp) y los Timestamp existentes', () => {
    const ts = Timestamp.fromMillis(1000);
    const out = toFirestore({ creado_en: SERVER_TIMESTAMP, otra: ts });
    expect(out.creado_en).toBe(SERVER_TIMESTAMP);
    expect(out.otra).toBe(ts);
  });
});

describe('Firestore → modelo', () => {
  it('convierte Timestamp en Date y añade el uid', () => {
    const entity = fromFirestore<{
      uid: string;
      fecha: Date;
      reloj: { inicio: Date };
      lista: Date[];
    }>('doc-1', {
      fecha: Timestamp.fromMillis(86_400_000),
      reloj: { inicio: Timestamp.fromMillis(0) },
      lista: [Timestamp.fromMillis(1000)],
    });
    expect(entity.uid).toBe('doc-1');
    expect(entity.fecha).toEqual(new Date(86_400_000));
    expect(entity.reloj.inicio).toEqual(new Date(0));
    expect(entity.lista[0]).toEqual(new Date(1000));
  });

  it('el uid del documento prevalece sobre un campo uid en los datos', () => {
    expect(fromFirestore<{ uid: string }>('real', { uid: 'falso' }).uid).toBe('real');
  });

  it('deja intactos los valores primitivos', () => {
    expect(fromFirestoreValue(3)).toBe(3);
    expect(fromFirestoreValue('a')).toBe('a');
    expect(fromFirestoreValue(null)).toBeNull();
  });
});
