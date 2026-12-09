import { describe, expect, it } from 'vitest';

import {
  asistenciaId,
  bienestarId,
  generarCodigoInvitacion,
  isCodigoInvitacion,
  respuestaId,
} from './ids';

describe('IDs deterministas', () => {
  it('bienestar = eventoUid_jugadorUid_fase', () => {
    expect(bienestarId('ent-1', 'p-9', 'pre')).toBe('ent-1_p-9_pre');
    expect(bienestarId('par-3', 'p-9', 'post')).toBe('par-3_p-9_post');
  });

  it('respuesta y asistencia = jugadorUid', () => {
    expect(respuestaId('p-9')).toBe('p-9');
    expect(asistenciaId('p-9')).toBe('p-9');
  });

  it('rechaza segmentos vacíos o con «/»', () => {
    expect(() => bienestarId('', 'p', 'pre')).toThrow('eventoUid');
    expect(() => respuestaId('a/b')).toThrow('jugadorUid');
  });
});

describe('código de invitación', () => {
  it('8 caracteres en mayúsculas y dígitos, sin ambiguos', () => {
    for (let i = 0; i < 50; i++) {
      const codigo = generarCodigoInvitacion();
      expect(isCodigoInvitacion(codigo)).toBe(true);
      expect(codigo).not.toMatch(/[O0I1]/);
    }
  });

  it('es determinista con una fuente aleatoria fija y cubre los extremos', () => {
    expect(generarCodigoInvitacion(() => 0)).toBe('AAAAAAAA');
    expect(generarCodigoInvitacion(() => 0.999999)).toBe('99999999');
  });

  it('valida el formato', () => {
    expect(isCodigoInvitacion('ABCD1234')).toBe(true);
    expect(isCodigoInvitacion('abcd1234')).toBe(false);
    expect(isCodigoInvitacion('ABC123')).toBe(false);
  });
});
