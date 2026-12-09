import { describe, expect, it } from 'vitest';

import {
  authReducer,
  deriveSessionGate,
  initialAuthState,
  type AuthState,
  type SessionGateInput,
} from './session';

describe('authReducer: signed_out → signing_in → signed_in (§8.1)', () => {
  const s = (status: AuthState['status']): AuthState => ({ status });

  it('arranca restaurando la sesión persistida', () => {
    expect(initialAuthState).toEqual({ status: 'restoring' });
  });

  it('onAuthStateChanged decide la sesión real', () => {
    expect(authReducer(s('restoring'), { type: 'AUTH_CHANGED', signedIn: false })).toEqual(
      s('signed_out'),
    );
    expect(authReducer(s('restoring'), { type: 'AUTH_CHANGED', signedIn: true })).toEqual(
      s('signed_in'),
    );
    expect(authReducer(s('signing_in'), { type: 'AUTH_CHANGED', signedIn: true })).toEqual(
      s('signed_in'),
    );
    expect(authReducer(s('signed_in'), { type: 'AUTH_CHANGED', signedIn: false })).toEqual(
      s('signed_out'),
    );
  });

  it('el estado local solo marca el intento; nunca pone signed_in por sí mismo', () => {
    expect(authReducer(s('signed_out'), { type: 'SIGN_IN_STARTED' })).toEqual(s('signing_in'));
    expect(authReducer(s('signing_in'), { type: 'SIGN_IN_FAILED' })).toEqual(s('signed_out'));
    expect(authReducer(s('signed_in'), { type: 'SIGN_IN_STARTED' })).toEqual(s('signed_in'));
    expect(authReducer(s('restoring'), { type: 'SIGN_IN_STARTED' })).toEqual(s('restoring'));
    expect(authReducer(s('signed_out'), { type: 'SIGN_IN_FAILED' })).toEqual(s('signed_out'));
  });

  it('un «sin usuario» intermedio no cancela un intento en curso', () => {
    expect(authReducer(s('signing_in'), { type: 'AUTH_CHANGED', signedIn: false })).toEqual(
      s('signing_in'),
    );
  });
});

describe('deriveSessionGate: subestados tras signed_in', () => {
  const ready: SessionGateInput = {
    status: 'signed_in',
    emailVerified: true,
    profile: { perfil_completo: true, club_activo_uid: 'club-a' },
    miembro: { estado: 'activo' },
    solicitud: null,
  };

  it('fuera de signed_in devuelve el estado de autenticación', () => {
    for (const status of ['restoring', 'signed_out', 'signing_in'] as const) {
      expect(deriveSessionGate({ ...ready, status })).toBe(status);
    }
  });

  it.each<[string, Partial<SessionGateInput>, string]>([
    ['email sin verificar', { emailVerified: false }, 'email_no_verificado'],
    ['perfil aún cargando', { profile: undefined }, 'cargando'],
    ['perfil inexistente (se está creando)', { profile: null }, 'cargando'],
    ['sin club activo', { profile: { perfil_completo: true, club_activo_uid: null } }, 'sin_club'],
    ['miembro cargando', { miembro: undefined }, 'cargando'],
    ['solicitud cargando', { miembro: null, solicitud: undefined }, 'cargando'],
    ['miembro bloqueado', { miembro: { estado: 'bloqueado' } }, 'bloqueado'],
    ['miembro pendiente', { miembro: { estado: 'pendiente' } }, 'pendiente_aprobacion'],
    [
      'solicitud pendiente',
      { miembro: null, solicitud: { estado: 'pendiente' } },
      'pendiente_aprobacion',
    ],
    [
      'solicitud rechazada',
      { miembro: null, solicitud: { estado: 'rechazada' } },
      'solicitud_rechazada',
    ],
    [
      'solicitud aprobada sin miembro aún',
      { miembro: null, solicitud: { estado: 'aprobada' } },
      'cargando',
    ],
    ['ni miembro ni solicitud', { miembro: null, solicitud: null }, 'sin_club'],
    [
      'perfil incompleto',
      { profile: { perfil_completo: false, club_activo_uid: 'club-a' } },
      'perfil_incompleto',
    ],
    ['todo listo', {}, 'listo'],
  ])('%s → %s', (_name, patch, gate) => {
    expect(deriveSessionGate({ ...ready, ...patch })).toBe(gate);
  });

  it('el email sin verificar tiene prioridad sobre todo lo demás', () => {
    expect(
      deriveSessionGate({ ...ready, emailVerified: false, miembro: { estado: 'bloqueado' } }),
    ).toBe('email_no_verificado');
  });
});
