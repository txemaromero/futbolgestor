import type { FaseBienestar } from '../models';

/**
 * IDs deterministas de las operaciones repetibles (§5, idempotencia): reenviar la misma
 * operación sobrescribe el mismo documento en lugar de duplicarlo.
 */

/** `bienestar/{eventoUid_jugadorUid_fase}` */
export function bienestarId(eventoUid: string, jugadorUid: string, fase: FaseBienestar): string {
  assertSegment(eventoUid, 'eventoUid');
  assertSegment(jugadorUid, 'jugadorUid');
  return `${eventoUid}_${jugadorUid}_${fase}`;
}

/** Respuesta de convocatoria y asistencia: el ID es el persona_uid del jugador. */
export function respuestaId(jugadorUid: string): string {
  assertSegment(jugadorUid, 'jugadorUid');
  return jugadorUid;
}

export const asistenciaId = respuestaId;

const CODIGO_ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Código de invitación de 8 caracteres en mayúsculas y dígitos, sin caracteres ambiguos
 * (O/0, I/1). La unicidad la garantiza `codigos_invitacion/{codigo}` al crearlo.
 */
export function generarCodigoInvitacion(random: () => number = Math.random): string {
  let codigo = '';
  for (let i = 0; i < 8; i++) {
    codigo +=
      CODIGO_ALFABETO[Math.floor(random() * CODIGO_ALFABETO.length) % CODIGO_ALFABETO.length];
  }
  return codigo;
}

export function isCodigoInvitacion(value: string): boolean {
  return /^[A-Z0-9]{8}$/.test(value);
}

function assertSegment(value: string, name: string): void {
  if (value.length === 0 || value.includes('/')) {
    throw new Error(`${name} no es un ID de documento válido: "${value}"`);
  }
}
