/**
 * Respuesta de salud del backend. Función pura para poder testearla sin emulador.
 * La usa el callable `ping` para comprobar que el despliegue y la autenticación
 * de las callable functions funcionan (Fase 0).
 */
export interface HealthResponse {
  ok: true;
  service: 'futbolgestor-functions';
  uid: string;
  serverTime: string;
}

export function buildHealthResponse(uid: string, now: Date = new Date()): HealthResponse {
  if (uid.trim().length === 0) {
    throw new Error('uid vacío');
  }
  return {
    ok: true,
    service: 'futbolgestor-functions',
    uid,
    serverTime: now.toISOString(),
  };
}
