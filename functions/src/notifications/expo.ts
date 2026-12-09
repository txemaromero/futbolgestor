import { Expo, type ExpoPushMessage } from 'expo-server-sdk';

import type { MensajePush, ReciboPush, ServicioPush, TicketPush } from './push';

/**
 * `ServicioPush` real sobre la Expo Push API (`expo-server-sdk` 8, ESM; el paquete de funciones
 * es CommonJS y lo carga con el `require(esm)` de Node 24). Lotes de 100 mensajes y de 300
 * recibos; el SDK limita la concurrencia y reintenta con espera (ADR-0060).
 *
 * Un fallo de red de un lote no tira el resto: sus mensajes reciben un ticket de error (no se
 * guardan recibos ni se borran dispositivos por ello).
 */
export function servicioExpo(opciones: { accessToken?: string } = {}): ServicioPush {
  const expo = new Expo(opciones.accessToken ? { accessToken: opciones.accessToken } : {});
  return {
    esToken: (token) => Expo.isExpoPushToken(token),

    async enviar(mensajes: readonly MensajePush[]): Promise<TicketPush[]> {
      const lotes = expo.chunkPushNotifications(mensajes.map(aExpo));
      const tickets = await Promise.all(
        lotes.map(async (lote): Promise<TicketPush[]> => {
          try {
            return (await expo.sendPushNotificationsAsync(lote)) as TicketPush[];
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return lote.map(() => ({ status: 'error' as const, message }));
          }
        }),
      );
      return tickets.flat();
    },

    async recibos(ids: readonly string[]): Promise<Record<string, ReciboPush>> {
      const lotes = expo.chunkPushNotificationReceiptIds([...ids]);
      const partes = await Promise.all(
        lotes.map(async (lote) => {
          try {
            return (await expo.getPushNotificationReceiptsAsync(lote)) as Record<
              string,
              ReciboPush
            >;
          } catch {
            // Se reintentará en la siguiente ejecución.
            return {};
          }
        }),
      );
      return Object.assign({}, ...partes) as Record<string, ReciboPush>;
    },
  };
}

function aExpo(m: MensajePush): ExpoPushMessage {
  return {
    to: m.to,
    title: m.title,
    body: m.body,
    data: m.data,
    sound: m.sound,
    priority: m.priority,
    channelId: m.channelId,
    ...(m.categoryId ? { categoryId: m.categoryId } : {}),
  };
}
