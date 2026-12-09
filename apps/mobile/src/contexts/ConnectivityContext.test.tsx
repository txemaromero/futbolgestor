import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { act, renderHook, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeContexts, renderWithProviders } from '../../test/utils/renderWithProviders';
import { AppError } from '../domain/errors';
import { I18nProvider } from '../i18n';
import { guardarCifrado } from '../services/almacen-seguro.service';
import { guardarCache } from '../services/cache.service';
import { responderConvocatoria } from '../services/convocatorias.service';
import { leerCola, type NuevaOperacion } from '../services/offline-sync.service';
import { useSubmit } from '../shared/hooks/useSubmit';
import { OfflineAviso } from '../shared/shell/OfflineAviso';
import { AuthContext } from './AuthContext';
import { ConnectivityContext, ConnectivityProvider, useConnectivity } from './ConnectivityContext';
import { NotificationContext } from './NotificationContext';

vi.mock('../services/convocatorias.service', () => ({
  responderConvocatoria: vi.fn(async () => ({ incidencia: false })),
}));
vi.mock('../services/asistencia.service', () => ({ guardarAsistencia: vi.fn() }));
vi.mock('../services/bienestar.service', () => ({ guardarFormulario: vi.fn() }));
vi.mock('../services/salud.service', () => ({ reportarIncidencia: vi.fn() }));

const respuesta = (estado: 'confirmada' | 'rechazada' = 'confirmada'): NuevaOperacion => ({
  tipo: 'respuesta_convocatoria',
  datos: {
    convId: 'partido_p1',
    jugadorUid: 'p-ana',
    respondidoPor: 'p-ana',
    respuesta: { estado },
    equipoSalud: null,
  },
});
const contexto = { clubId: 'club-a', actorUid: 'u-1' };
const clave = 'respuesta_convocatoria:partido_p1:p-ana';
const errorRed = () => Object.assign(new Error('offline'), { code: 'unavailable' });

let cambiarRed: (estado: Partial<NetInfoState>) => void = () => undefined;

function conRed(online: boolean) {
  vi.mocked(NetInfo.fetch).mockResolvedValue({
    isConnected: online,
    isInternetReachable: online,
  } as NetInfoState);
}

function montar() {
  const contexts = makeContexts();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nProvider>
      <AuthContext.Provider value={contexts.auth}>
        <NotificationContext.Provider value={contexts.notifications}>
          <ConnectivityProvider>{children}</ConnectivityProvider>
        </NotificationContext.Provider>
      </AuthContext.Provider>
    </I18nProvider>
  );
  return { contexts, wrapper };
}

beforeEach(() => {
  vi.clearAllMocks();
  conRed(true);
  vi.mocked(NetInfo.addEventListener).mockImplementation((listener) => {
    cambiarRed = (estado) => listener(estado as NetInfoState);
    return () => undefined;
  });
});

describe('ConnectivityContext', () => {
  it('sin conexión: la operación se guarda en la cola del usuario, con su marcador', async () => {
    conRed(false);
    const { wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    await waitFor(() => expect(result.current.online).toBe(false));

    let r: unknown;
    await act(async () => {
      r = await result.current.ejecutar(respuesta(), contexto);
    });
    expect(r).toEqual({ estado: 'pendiente' });
    expect(responderConvocatoria).not.toHaveBeenCalled();
    expect(result.current.pendientes).toHaveLength(1);
    expect(result.current.pendienteDe(clave)).toMatchObject({ tipo: 'respuesta_convocatoria' });
    expect(result.current.pendienteDe('otra')).toBeNull();
    expect(await leerCola('u-1')).toHaveLength(1);

    // Otra respuesta al mismo objetivo sustituye a la anterior.
    await act(async () => {
      await result.current.ejecutar(respuesta('rechazada'), contexto);
    });
    expect(result.current.pendientes).toHaveLength(1);
    expect(result.current.pendienteDe(clave)).toMatchObject({
      datos: { respuesta: { estado: 'rechazada' } },
    });
  });

  it('sin conexión muestra la fecha de los datos guardados', async () => {
    await guardarCache('perfil:u-1', { nombre: 'Ana' }, new Date(2026, 2, 10, 9));
    conRed(false);
    const { wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    await waitFor(() => expect(result.current.actualizadoEn).toEqual(new Date(2026, 2, 10, 9)));
  });

  it('con conexión se envía al momento, sin fecha de la acción', async () => {
    const { wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    let r: unknown;
    await act(async () => {
      r = await result.current.ejecutar(respuesta(), contexto);
    });
    expect(r).toEqual({ estado: 'hecho', valor: { incidencia: false } });
    expect(responderConvocatoria).toHaveBeenCalledWith('club-a', {
      ...respuesta().datos,
      actorUid: 'u-1',
    });
    expect(result.current.pendientes).toEqual([]);
  });

  it('si la red falla al enviar, se encola; otro error se devuelve tal cual', async () => {
    const { wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(errorRed());
    const antes = Date.now();
    let r: unknown;
    await act(async () => {
      r = await result.current.ejecutar(respuesta(), contexto);
    });
    expect(r).toEqual({ estado: 'pendiente' });
    expect(result.current.pendientes).toHaveLength(1);
    // La red acaba de fallar: el primer reintento espera (backoff), no sale al momento.
    expect(result.current.pendientes[0]?.intentos).toBe(1);
    expect(result.current.pendientes[0]?.proximoIntento.getTime()).toBeGreaterThanOrEqual(
      antes + 5000,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(responderConvocatoria).toHaveBeenCalledTimes(1);
    expect(result.current.pendientes).toHaveLength(1);

    vi.mocked(responderConvocatoria).mockRejectedValueOnce(
      new AppError('permission-denied', 'errors.permissionDenied'),
    );
    await act(async () => {
      await expect(result.current.ejecutar(respuesta(), contexto)).rejects.toMatchObject({
        code: 'permission-denied',
      });
    });
  });

  it('al recuperar la conexión envía la cola con la fecha de la acción y avisa', async () => {
    conRed(false);
    const { contexts, wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    await waitFor(() => expect(result.current.online).toBe(false));
    await act(async () => {
      await result.current.ejecutar(respuesta(), contexto);
    });

    await act(async () => {
      cambiarRed({ isConnected: true, isInternetReachable: true });
    });
    await waitFor(() => expect(result.current.pendientes).toEqual([]));
    expect(responderConvocatoria).toHaveBeenCalledWith(
      'club-a',
      expect.objectContaining({ actorUid: 'u-1', accionEn: expect.any(Date) }),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'offline.sincronizadas',
      params: { count: 1 },
    });
    expect(await leerCola('u-1')).toEqual([]);
  });

  it('lo que el servidor rechaza sale de la cola con un aviso del motivo', async () => {
    conRed(false);
    const { contexts, wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    await waitFor(() => expect(result.current.online).toBe(false));
    await act(async () => {
      await result.current.ejecutar(respuesta(), contexto);
    });
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(
      new AppError('conflict', 'convocatorias.respuesta.cerrada'),
    );
    await act(async () => {
      cambiarRed({ isConnected: true, isInternetReachable: true });
    });
    await waitFor(() => expect(result.current.pendientes).toEqual([]));
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'error',
      messageKey: 'offline.rechazada',
      params: {
        operacion: 'la respuesta a la convocatoria',
        motivo: 'Las respuestas están cerradas.',
      },
    });
  });

  it('sin red de nuevo al sincronizar: se queda con su próximo reintento', async () => {
    conRed(false);
    const { wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    await waitFor(() => expect(result.current.online).toBe(false));
    await act(async () => {
      await result.current.ejecutar(respuesta(), contexto);
    });
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(errorRed());
    const antes = Date.now();
    await act(async () => {
      cambiarRed({ isConnected: true, isInternetReachable: true });
    });
    await waitFor(() => expect(result.current.pendientes[0]?.intentos).toBe(1));
    const proximo = result.current.pendientes[0]?.proximoIntento.getTime() ?? 0;
    expect(proximo).toBeGreaterThanOrEqual(antes + 5000);
    expect((await leerCola('u-1'))[0]?.intentos).toBe(1);
  });

  it('al abrir la app con conexión envía lo que quedó en la cola', async () => {
    await guardarCifrado(
      'futbolgestor:cola:u-1',
      JSON.stringify([
        {
          id: 'x',
          tipo: 'respuesta_convocatoria',
          clave,
          clubId: 'club-a',
          actorUid: 'u-1',
          accionEn: { __fecha: '2026-03-10T08:00:00.000Z' },
          intentos: 0,
          proximoIntento: { __fecha: '2026-03-10T08:00:00.000Z' },
          datos: respuesta().datos,
        },
      ]),
    );
    const { wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    await waitFor(() => expect(responderConvocatoria).toHaveBeenCalled());
    await waitFor(() => expect(result.current.pendientes).toEqual([]));
    expect(vi.mocked(responderConvocatoria).mock.calls[0]?.[1]).toMatchObject({
      accionEn: new Date('2026-03-10T08:00:00.000Z'),
    });
  });

  it('lo que se encola mientras se lee la cola guardada no se pierde', async () => {
    const otra = respuesta();
    otra.datos = { ...otra.datos, convId: 'partido_p2' };
    await guardarCifrado(
      'futbolgestor:cola:u-1',
      JSON.stringify([
        {
          id: 'x',
          tipo: 'respuesta_convocatoria',
          clave: 'respuesta_convocatoria:partido_p2:p-ana',
          clubId: 'club-a',
          actorUid: 'u-1',
          accionEn: { __fecha: '2026-03-10T08:00:00.000Z' },
          intentos: 0,
          proximoIntento: { __fecha: '2026-03-10T08:00:00.000Z' },
          datos: otra.datos,
        },
      ]),
    );
    // La lectura de la cola guardada tarda (descifrar) hasta que se suelta.
    const getItem = vi.mocked(AsyncStorage.getItem);
    const original = getItem.getMockImplementation();
    let soltar: () => void = () => undefined;
    const puerta = new Promise<void>((resolve) => {
      soltar = resolve;
    });
    getItem.mockImplementation(async (k: string) => {
      if (k === 'futbolgestor:cola:u-1') await puerta;
      return original ? original(k) : null;
    });
    try {
      conRed(false);
      const { wrapper } = montar();
      const { result } = await renderHook(() => useConnectivity(), { wrapper });
      await waitFor(() => expect(result.current.online).toBe(false));
      let envio: Promise<unknown> = Promise.resolve();
      await act(async () => {
        envio = result.current.ejecutar(respuesta(), contexto);
        await Promise.resolve();
      });
      await act(async () => {
        soltar();
        await envio;
      });
      expect(result.current.pendientes.map((o) => o.clave)).toEqual([
        'respuesta_convocatoria:partido_p2:p-ana',
        clave,
      ]);
      expect(await leerCola('u-1')).toHaveLength(2);
    } finally {
      if (original) getItem.mockImplementation(original);
    }
  });

  it('un envío con conexión retira de la cola lo pendiente para el mismo objetivo', async () => {
    const { wrapper } = montar();
    const { result } = await renderHook(() => useConnectivity(), { wrapper });
    vi.mocked(responderConvocatoria).mockRejectedValueOnce(errorRed());
    await act(async () => {
      await result.current.ejecutar(respuesta(), contexto);
    });
    expect(result.current.pendientes).toHaveLength(1);
    await act(async () => {
      await result.current.ejecutar(respuesta('rechazada'), contexto);
    });
    await waitFor(() => expect(result.current.pendientes).toEqual([]));
  });
});

describe('sin conexión en la UI', () => {
  it('banner: modo offline con la fecha y los cambios pendientes', async () => {
    const pendientes = [{ id: 'a' }, { id: 'b' }] as never[];
    await renderWithProviders(<OfflineAviso />, {
      connectivity: { online: false, actualizadoEn: new Date(2026, 2, 10, 9, 5), pendientes },
    });
    const banner = screen.getByTestId('offline-banner');
    expect(banner).toHaveTextContent(/Modo offline · Datos actualizados el/);
    expect(banner).toHaveTextContent(/2 cambios pendientes de sincronizar/);
  });

  it('banner sin fecha de los datos guardados', async () => {
    await renderWithProviders(<OfflineAviso />, { connectivity: { online: false } });
    expect(screen.getByTestId('offline-banner')).toHaveTextContent(
      'Modo offline · Se muestran los datos guardados',
    );
  });

  it('banner con conexión mientras quedan cambios por enviar', async () => {
    await renderWithProviders(<OfflineAviso />, {
      connectivity: { online: true, pendientes: [{ id: 'a' }] as never[], sincronizando: true },
    });
    const banner = screen.getByTestId('offline-banner');
    expect(banner).toHaveTextContent(/Sincronizando los cambios hechos sin conexión/);
    expect(banner).toHaveTextContent(/1 cambio pendiente de sincronizar/);
  });

  it('con conexión y sin pendientes no hay banner', async () => {
    await renderWithProviders(<OfflineAviso />);
    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('las acciones que necesitan conexión avisan; las de la cola, no', async () => {
    const contexts = makeContexts({ connectivity: { online: false } });
    const { result } = await renderHook(() => useSubmit(), {
      wrapper: ({ children }) => (
        <I18nProvider>
          <ConnectivityContext.Provider value={contexts.connectivity}>
            {children}
          </ConnectivityContext.Provider>
        </I18nProvider>
      ),
    });
    const accion = vi.fn(async () => 'ok');
    let r: unknown;
    await act(async () => {
      r = await result.current.run(accion);
    });
    expect(r).toEqual({ ok: false });
    expect(accion).not.toHaveBeenCalled();
    expect(result.current.error).toBe('offline.requiereConexion');
    await act(async () => {
      r = await result.current.run(accion, { sinConexion: true });
    });
    expect(r).toEqual({ ok: true, value: 'ok' });
  });
});
