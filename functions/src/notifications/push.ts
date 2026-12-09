/**
 * Servicio de push (Expo Push API) visto desde las funciones: una interfaz pequeña para poder
 * sustituirlo en los tests. La implementación real está en `expo.ts` (ADR-0060).
 */

export interface MensajePush {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  /** `default`, el sonido de urgencia (`urgente.wav`) o `null` (sin sonido). */
  sound: string | null;
  priority: 'default' | 'normal' | 'high';
  channelId: string;
  categoryId?: string;
}

export type TicketPush =
  { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } };

export type ReciboPush =
  { status: 'ok' } | { status: 'error'; message: string; details?: { error?: string } };

export interface ServicioPush {
  /** Envía en lotes; devuelve un ticket por mensaje, en el mismo orden. */
  enviar(mensajes: readonly MensajePush[]): Promise<TicketPush[]>;
  /** Recibos de unos tickets (los que aún no están listos no aparecen). */
  recibos(ids: readonly string[]): Promise<Record<string, ReciboPush>>;
  esToken(token: string): boolean;
}

/** Errores que indican que el token ya no sirve y hay que borrarlo. */
export function tokenInvalido(r: TicketPush | ReciboPush): boolean {
  return r.status === 'error' && r.details?.error === 'DeviceNotRegistered';
}
