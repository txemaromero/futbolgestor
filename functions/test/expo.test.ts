import { beforeEach, describe, expect, it, vi } from 'vitest';

import { servicioExpo } from '../src/notifications/expo';
import type { MensajePush } from '../src/notifications/push';

const sdk = vi.hoisted(() => ({
  enviar: vi.fn(),
  recibos: vi.fn(),
  opciones: [] as unknown[],
}));

vi.mock('expo-server-sdk', () => {
  class Expo {
    static isExpoPushToken = (t: unknown) =>
      typeof t === 'string' && t.startsWith('ExponentPushToken[');
    constructor(opciones: unknown) {
      sdk.opciones.push(opciones);
    }
    chunkPushNotifications<T>(m: T[]) {
      const out: T[][] = [];
      for (let i = 0; i < m.length; i += 2) out.push(m.slice(i, i + 2));
      return out;
    }
    chunkPushNotificationReceiptIds(ids: string[]) {
      return ids.map((id) => [id]);
    }
    sendPushNotificationsAsync = sdk.enviar;
    getPushNotificationReceiptsAsync = sdk.recibos;
  }
  return { Expo };
});

const mensaje = (to: string, categoryId?: string): MensajePush => ({
  to,
  title: 't',
  body: 'b',
  data: { url: 'futbolgestor://n/c/partido/p' },
  sound: 'default',
  priority: 'default',
  channelId: 'default',
  ...(categoryId ? { categoryId } : {}),
});

describe('servicioExpo', () => {
  beforeEach(() => {
    sdk.enviar.mockReset();
    sdk.recibos.mockReset();
    sdk.opciones.length = 0;
  });

  it('valida tokens y pasa el access token solo si existe', () => {
    servicioExpo();
    servicioExpo({ accessToken: 'secreto' });
    expect(sdk.opciones).toEqual([{}, { accessToken: 'secreto' }]);
    const s = servicioExpo();
    expect(s.esToken('ExponentPushToken[abc]')).toBe(true);
    expect(s.esToken('otro')).toBe(false);
  });

  it('envía por lotes, conserva el orden y un lote caído da tickets de error', async () => {
    sdk.enviar
      .mockResolvedValueOnce([
        { status: 'ok', id: 't1' },
        { status: 'ok', id: 't2' },
      ])
      .mockRejectedValueOnce(new Error('red'));
    const tickets = await servicioExpo().enviar([
      mensaje('A', 'convocatoria'),
      mensaje('B'),
      mensaje('C'),
    ]);
    expect(tickets).toEqual([
      { status: 'ok', id: 't1' },
      { status: 'ok', id: 't2' },
      { status: 'error', message: 'red' },
    ]);
    const primerLote = sdk.enviar.mock.calls[0]?.[0] as Record<string, unknown>[];
    expect(primerLote[0]).toMatchObject({
      to: 'A',
      categoryId: 'convocatoria',
      channelId: 'default',
    });
    expect(primerLote[1]).not.toHaveProperty('categoryId');
  });

  it('une los recibos de todos los lotes e ignora los que fallan', async () => {
    sdk.recibos
      .mockResolvedValueOnce({ r1: { status: 'ok' } })
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce({
        r3: { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
      });
    expect(await servicioExpo().recibos(['r1', 'r2', 'r3'])).toEqual({
      r1: { status: 'ok' },
      r3: { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
    });
  });
});
