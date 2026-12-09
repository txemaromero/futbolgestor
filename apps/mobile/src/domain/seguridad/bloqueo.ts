import { thresholds } from '../config/thresholds';

/**
 * Bloqueo con biometría (§14, ADR-0066). Es opcional y se activa en cada dispositivo. La app
 * se bloquea al volver de segundo plano tras más de `thresholds.seguridad.bloqueoMinutos`. Al
 * arrancar, cuenta el tiempo desde la última salida a segundo plano guardada. Si no hay
 * ninguna (la app se cerró sin pasar por segundo plano), también se bloquea.
 */
export const BLOQUEO_MS = thresholds.seguridad.bloqueoMinutos * 60_000;

export function debeBloquear(
  activada: boolean,
  salidaMs: number | null,
  ahoraMs: number,
  umbralMs: number = BLOQUEO_MS,
): boolean {
  if (!activada) return false;
  if (salidaMs === null) return true;
  return ahoraMs - salidaMs > umbralMs;
}

/** Qué ofrece el dispositivo para desbloquear. */
export type MetodoBiometrico = 'huella' | 'cara' | 'iris';

/** Resultado de pedir la biometría al sistema. */
export type ResultadoBiometria = 'ok' | 'cancelado' | 'no_disponible' | 'fallo';

/** Errores de `expo-local-authentication` → resultado para la UI. */
export function resultadoDeError(error: string): ResultadoBiometria {
  switch (error) {
    case 'user_cancel':
    case 'system_cancel':
    case 'app_cancel':
    case 'user_fallback':
      return 'cancelado';
    case 'not_enrolled':
    case 'not_available':
    case 'passcode_not_set':
      return 'no_disponible';
    default:
      return 'fallo';
  }
}

/** Texto principal del método (el primero que ofrece el dispositivo; huella por defecto). */
export function metodoPrincipal(metodos: readonly MetodoBiometrico[]): MetodoBiometrico {
  return metodos[0] ?? 'huella';
}
