import type { EstadoMiembro, EstadoSolicitud } from '../../models';

/**
 * Máquina de estados de la sesión (§8.1).
 *
 * Estado de autenticación: `restoring → signed_out → signing_in → signed_in`.
 * - `restoring` es el arranque, mientras Firebase restaura la sesión persistida: evita
 *   mostrar el login un instante a quien ya tenía sesión.
 * - La sesión real solo la decide `onAuthStateChanged` (evento `AUTH_CHANGED`): el estado
 *   local marca `signing_in` mientras se intenta entrar, pero nunca pone `signed_in` por sí
 *   mismo.
 */
export type AuthStatus = 'restoring' | 'signed_out' | 'signing_in' | 'signed_in';

export interface AuthState {
  status: AuthStatus;
}

export type AuthEvent =
  | { type: 'SIGN_IN_STARTED' }
  | { type: 'SIGN_IN_FAILED' }
  | { type: 'AUTH_CHANGED'; signedIn: boolean };

export const initialAuthState: AuthState = { status: 'restoring' };

export function authReducer(state: AuthState, event: AuthEvent): AuthState {
  switch (event.type) {
    case 'SIGN_IN_STARTED':
      return state.status === 'signed_out' ? { status: 'signing_in' } : state;
    case 'SIGN_IN_FAILED':
      return state.status === 'signing_in' ? { status: 'signed_out' } : state;
    case 'AUTH_CHANGED':
      if (event.signedIn) return { status: 'signed_in' };
      // Mientras se está entrando, un «sin usuario» intermedio no cancela el intento.
      return state.status === 'signing_in' ? state : { status: 'signed_out' };
    default:
      return state;
  }
}

/**
 * Subestados tras `signed_in` (§8.1), en orden de prioridad:
 * email_no_verificado → sin_club → pendiente_aprobacion / solicitud_rechazada / bloqueado →
 * perfil_incompleto → listo. `cargando` mientras falta algún dato para decidir.
 */
export type SessionGate =
  | 'restoring'
  | 'signed_out'
  | 'signing_in'
  | 'cargando'
  | 'email_no_verificado'
  | 'sin_club'
  | 'pendiente_aprobacion'
  | 'solicitud_rechazada'
  | 'bloqueado'
  | 'perfil_incompleto'
  | 'listo';

/** `undefined` = todavía cargando; `null` = no existe. */
export type Loadable<T> = T | null | undefined;

export interface SessionGateInput {
  status: AuthStatus;
  emailVerified: boolean;
  profile: Loadable<{ perfil_completo: boolean; club_activo_uid?: string | null }>;
  miembro: Loadable<{ estado: EstadoMiembro }>;
  solicitud: Loadable<{ estado: EstadoSolicitud }>;
}

export function deriveSessionGate(input: SessionGateInput): SessionGate {
  const { status, emailVerified, profile, miembro, solicitud } = input;
  if (status !== 'signed_in') return status;
  if (!emailVerified) return 'email_no_verificado';
  // El perfil de `users/` se crea al entrar; mientras no llega, se espera.
  if (!profile) return 'cargando';
  if (!profile.club_activo_uid) return 'sin_club';
  if (miembro === undefined || solicitud === undefined) return 'cargando';

  if (miembro) {
    if (miembro.estado === 'bloqueado') return 'bloqueado';
    if (miembro.estado === 'pendiente') return 'pendiente_aprobacion';
    return profile.perfil_completo ? 'listo' : 'perfil_incompleto';
  }
  if (solicitud?.estado === 'pendiente') return 'pendiente_aprobacion';
  if (solicitud?.estado === 'rechazada') return 'solicitud_rechazada';
  // Aprobada pero el miembro aún no es visible: se espera a que llegue.
  if (solicitud?.estado === 'aprobada') return 'cargando';
  return 'sin_club';
}
