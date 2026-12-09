import { describe, expect, it } from 'vitest';

import { BLOQUEO_MS, debeBloquear, metodoPrincipal, resultadoDeError } from './bloqueo';

const ahora = new Date(2026, 11, 5, 10).getTime();

describe('bloqueo con biometría (§14)', () => {
  it('se bloquea tras más de 5 minutos fuera; justo 5, no', () => {
    expect(BLOQUEO_MS).toBe(5 * 60_000);
    expect(debeBloquear(true, ahora - BLOQUEO_MS - 1, ahora)).toBe(true);
    expect(debeBloquear(true, ahora - BLOQUEO_MS, ahora)).toBe(false);
    expect(debeBloquear(true, ahora - 1000, ahora)).toBe(false);
  });

  it('sin salida registrada (arranque tras cerrar la app) se bloquea; desactivada, nunca', () => {
    expect(debeBloquear(true, null, ahora)).toBe(true);
    expect(debeBloquear(false, null, ahora)).toBe(false);
    expect(debeBloquear(false, ahora - 3_600_000, ahora)).toBe(false);
  });

  it('errores del sistema: cancelar no es un fallo; sin huella, no disponible', () => {
    for (const e of ['user_cancel', 'system_cancel', 'app_cancel', 'user_fallback']) {
      expect(resultadoDeError(e)).toBe('cancelado');
    }
    for (const e of ['not_enrolled', 'not_available', 'passcode_not_set']) {
      expect(resultadoDeError(e)).toBe('no_disponible');
    }
    expect(resultadoDeError('lockout')).toBe('fallo');
    expect(resultadoDeError('authentication_failed')).toBe('fallo');
  });

  it('método principal: el primero que ofrece el dispositivo, huella si no se sabe', () => {
    expect(metodoPrincipal(['cara', 'huella'])).toBe('cara');
    expect(metodoPrincipal([])).toBe('huella');
  });
});
