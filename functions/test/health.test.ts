import { describe, expect, it } from 'vitest';

import { buildHealthResponse } from '../src/lib/health';

describe('buildHealthResponse', () => {
  it('devuelve ok con el uid y la hora del servidor en ISO', () => {
    const now = new Date('2026-01-02T03:04:05.000Z');
    expect(buildHealthResponse('uid-123', now)).toEqual({
      ok: true,
      service: 'futbolgestor-functions',
      uid: 'uid-123',
      serverTime: '2026-01-02T03:04:05.000Z',
    });
  });

  it('rechaza un uid vacío', () => {
    expect(() => buildHealthResponse('   ')).toThrow('uid vacío');
  });
});
