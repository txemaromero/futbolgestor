import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { onSnapshot, updateDoc, writeBatch } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createMockBatch,
  mockQuerySnapshot,
  type MockRef,
} from '../../../test/mocks/firebase-firestore';
import { expoLinking, mockNavigation } from '../../../test/mocks/libraries';
import { renderWithProviders } from '../../../test/utils/renderWithProviders';
import { crearLinking } from '../../navigation/RootNavigator';
import { ShellHeader } from '../shell/ShellHeader';
import { BandejaScreen } from './BandejaScreen';
import { ActivarPushCard, EstadoPush } from './PushPermiso';
import { useDestinoNotificaciones } from './useDestinoNotificaciones';

const path = (ref: unknown) => (ref as MockRef).path;
const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));

/** Emite la bandeja por el `onSnapshot` de `users/u-1/notificaciones`. */
async function emitirBandeja(docs: Record<string, unknown>[]) {
  const call = vi
    .mocked(onSnapshot)
    .mock.calls.find(
      ([q]) => path((q as unknown as { ref: MockRef }).ref) === 'users/u-1/notificaciones',
    );
  const next = call![1] as (s: unknown) => void;
  await act(async () =>
    next(
      mockQuerySnapshot(
        docs.map((d) => ({ path: `users/u-1/notificaciones/${String(d.id)}`, data: d })),
      ),
    ),
  );
}

const FECHA = Date.UTC(2026, 11, 5, 17, 30);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Bandeja', () => {
  it('pinta cada notificación en el idioma de la app y marca las no leídas y urgentes', async () => {
    await renderWithProviders(<BandejaScreen />);
    expect(screen.getByTestId('bandeja-cargando')).toBeTruthy();
    await emitirBandeja([
      {
        id: 'n-1',
        club_uid: 'club-a',
        tipo: 'convocatoria_publicada',
        titulo_key: 'push.convocatoria_publicada.titulo',
        cuerpo_key: 'push.convocatoria_publicada.cuerpo',
        params: {
          jugador: 'Ana Pérez',
          evento_tipo: 'partido',
          titulo: 'CD Rival',
          fecha_ms: FECHA,
        },
        ref: { tipo: 'convocatoria', uid: 'partido_p1' },
        prioridad: 'normal',
        leida: false,
        creado_en: new Date(FECHA),
      },
      {
        id: 'n-2',
        club_uid: 'club-a',
        tipo: 'cambio_evento',
        titulo_key: 'push.cambio_evento.titulo',
        cuerpo_key: 'push.cambio_evento.cuerpo',
        params: { evento_tipo: 'entrenamiento', titulo: '', fecha_ms: FECHA, lugar: 'Campo 2' },
        ref: { tipo: 'entrenamiento', uid: 'e1' },
        prioridad: 'alta',
        leida: true,
        creado_en: null,
      },
      {
        id: 'n-3',
        club_uid: 'club-a',
        tipo: 'documento_caduca',
        titulo_key: 'push.desconocida.titulo',
        cuerpo_key: 'push.desconocida.cuerpo',
        params: {},
        ref: { tipo: 'documento_medico', uid: 'd1' },
        prioridad: 'normal',
        leida: true,
        creado_en: null,
      },
    ]);
    const n1 = screen.getByTestId('notificacion-n-1');
    expect(n1).toHaveTextContent(/Nueva convocatoria · Ana Pérez/);
    expect(n1).toHaveTextContent(/vs CD Rival, .*18:30\. Confirma si vas\./);
    expect(screen.getByTestId('no-leida-n-1')).toBeTruthy();
    expect(screen.queryByTestId('no-leida-n-2')).toBeNull();
    expect(screen.getByTestId('notificacion-n-2')).toHaveTextContent(
      /Cambio de última hora.*Entrenamiento: ahora el .* en Campo 2\./,
    );
    expect(screen.getByTestId('notificacion-n-2')).toHaveTextContent(/Urgente/);
    // Clave desconocida: título genérico.
    expect(screen.getByTestId('notificacion-n-3')).toHaveTextContent(/Notificaciones/);
  });

  it('abrir una notificación la marca como leída y abre su entidad', async () => {
    const { contexts } = await renderWithProviders(<BandejaScreen />);
    await emitirBandeja([
      {
        id: 'n-1',
        club_uid: 'club-b',
        tipo: 'gol',
        titulo_key: 'push.gol.propio',
        cuerpo_key: 'push.gol.cuerpo',
        params: {
          marcador: '1-0',
          equipo: 'Alevín A',
          evento_tipo: 'partido',
          titulo: 'R',
          minuto: 3,
        },
        ref: { tipo: 'partido', uid: 'p1' },
        prioridad: 'normal',
        leida: false,
        creado_en: null,
      },
    ]);
    await press('notificacion-n-1');
    expect(path(vi.mocked(updateDoc).mock.calls[0]![0])).toBe('users/u-1/notificaciones/n-1');
    expect(contexts.push.abrirEnlace).toHaveBeenCalledWith({
      clubUid: 'club-b',
      ref: { tipo: 'partido', uid: 'p1' },
    });
  });

  it('marca todas como leídas en un batch; vacía muestra el estado vacío', async () => {
    const batch = createMockBatch();
    vi.mocked(writeBatch).mockReturnValueOnce(batch as never);
    await renderWithProviders(<BandejaScreen />);
    const base = {
      club_uid: 'club-a',
      tipo: 'gol',
      titulo_key: 'push.gol.rival',
      cuerpo_key: 'push.gol.cuerpo',
      params: {},
      ref: { tipo: 'partido', uid: 'p1' },
      prioridad: 'normal',
      creado_en: null,
    };
    await emitirBandeja([
      { ...base, id: 'n-1', leida: false },
      { ...base, id: 'n-2', leida: true },
      { ...base, id: 'n-3', leida: false },
    ]);
    await press('btn-marcar-todas');
    expect(batch.update.mock.calls.map(([r]) => path(r))).toEqual([
      'users/u-1/notificaciones/n-1',
      'users/u-1/notificaciones/n-3',
    ]);

    await emitirBandeja([]);
    expect(screen.getByTestId('bandeja-vacia')).toBeTruthy();
    expect(screen.queryByTestId('btn-marcar-todas')).toBeNull();
  });

  it('si falla marcar todas, avisa del error', async () => {
    const batch = createMockBatch();
    batch.commit.mockRejectedValueOnce({ code: 'unavailable' });
    vi.mocked(writeBatch).mockReturnValueOnce(batch as never);
    const { contexts } = await renderWithProviders(<BandejaScreen />);
    await emitirBandeja([
      {
        id: 'n-1',
        club_uid: 'club-a',
        tipo: 'gol',
        titulo_key: 'push.gol.rival',
        cuerpo_key: 'push.gol.cuerpo',
        params: {},
        ref: { tipo: 'partido', uid: 'p1' },
        prioridad: 'normal',
        leida: false,
        creado_en: null,
      },
    ]);
    await press('btn-marcar-todas');
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error' }),
    );
  });
});

describe('Campana de la cabecera', () => {
  it('muestra las no leídas y abre la bandeja', async () => {
    await renderWithProviders(<ShellHeader />, { notifications: { unreadCount: 120 } });
    const campana = screen.getByTestId('btn-bandeja');
    expect(campana.props.accessibilityLabel).toBe('Notificaciones, 120 sin leer');
    expect(screen.getByTestId('badge-no-leidas')).toHaveTextContent('99+');
    await press('btn-bandeja');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Bandeja');
  });

  it('sin no leídas no hay contador', async () => {
    await renderWithProviders(<ShellHeader />);
    expect(screen.queryByTestId('badge-no-leidas')).toBeNull();
    expect(screen.getByTestId('btn-bandeja').props.accessibilityLabel).toBe('Notificaciones');
  });
});

describe('Permiso de notificaciones', () => {
  it('la explicación previa aparece con el permiso sin pedir y permite activarlo o posponerlo', async () => {
    const { contexts } = await renderWithProviders(<ActivarPushCard />, {
      push: { permiso: 'pendiente' },
    });
    expect(screen.getByTestId('card-activar-push')).toHaveTextContent(/Activa las notificaciones/);
    await press('btn-activar-push');
    expect(contexts.push.pedirPermiso).toHaveBeenCalled();
    await press('btn-posponer-push');
    expect(contexts.push.posponer).toHaveBeenCalled();
  });

  it.each(['concedido', 'denegado', 'no_disponible', null] as const)(
    'con el permiso %s no aparece',
    async (permiso) => {
      await renderWithProviders(<ActivarPushCard />, { push: { permiso } });
      expect(screen.queryByTestId('card-activar-push')).toBeNull();
    },
  );

  it('pospuesta no aparece', async () => {
    await renderWithProviders(<ActivarPushCard />, {
      push: { permiso: 'pendiente', pospuesto: true },
    });
    expect(screen.queryByTestId('card-activar-push')).toBeNull();
  });

  it('el Perfil muestra el estado y la acción que corresponde', async () => {
    const { contexts } = await renderWithProviders(<EstadoPush />, {
      push: { permiso: 'pendiente' },
    });
    expect(screen.getByTestId('estado-push-pendiente')).toHaveTextContent(/Desactivadas/);
    await press('btn-perfil-activar-push');
    expect(contexts.push.pedirPermiso).toHaveBeenCalled();
  });

  it('bloqueado: abre los ajustes del sistema', async () => {
    await renderWithProviders(<EstadoPush />, { push: { permiso: 'denegado' } });
    await press('btn-ajustes-push');
    expect(expoLinking.openSettings).toHaveBeenCalled();
  });

  it('Expo Go: sin botones', async () => {
    await renderWithProviders(<EstadoPush />, { push: { permiso: 'no_disponible' } });
    expect(screen.getByTestId('estado-push-no_disponible')).toHaveTextContent(/Expo Go/);
    expect(screen.queryByTestId('btn-perfil-activar-push')).toBeNull();
    expect(screen.queryByTestId('btn-ajustes-push')).toBeNull();
  });

  it('sin estado aún no pinta nada', async () => {
    await renderWithProviders(<EstadoPush />, { push: { permiso: null } });
    expect(screen.queryByTestId('estado-push')).toBeNull();
  });
});

function Destino() {
  useDestinoNotificaciones();
  return null;
}

describe('Abrir el destino de una notificación', () => {
  it('navega a la pantalla de la entidad con el rol activo', async () => {
    const { contexts } = await renderWithProviders(<Destino />, {
      push: { destinoPendiente: { clubUid: 'club-a', ref: { tipo: 'partido', uid: 'p1' } } },
    });
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Main', {
      screen: 'calendario',
      params: { screen: 'EventoDetalle', params: { tipo: 'partido', uid: 'p1' }, initial: false },
    });
    expect(contexts.push.completarDestino).toHaveBeenCalled();
  });

  it('pestaña Inicio cuando el rol no tiene pantalla para la entidad', async () => {
    await renderWithProviders(<Destino />, {
      push: { destinoPendiente: { clubUid: 'club-a', ref: { tipo: 'equipo', uid: 'eq-1' } } },
    });
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Main', { screen: 'inicio' });
  });

  it('Gestión sin parámetros (solicitudes del coordinador)', async () => {
    await renderWithProviders(<Destino />, {
      role: { roles: ['coordinador'], activeRole: 'coordinador', visibleTeams: 'all' },
      push: { destinoPendiente: { clubUid: 'club-a', ref: { tipo: 'solicitud', uid: 'u-9' } } },
    });
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Main', {
      screen: 'gestion',
      params: { screen: 'Solicitudes', params: undefined, initial: false },
    });
  });

  it('cambia antes al club de la notificación', async () => {
    const { contexts } = await renderWithProviders(<Destino />, {
      club: { clubIds: ['club-a', 'club-b'] },
      push: { destinoPendiente: { clubUid: 'club-b', ref: { tipo: 'partido', uid: 'p1' } } },
    });
    expect(contexts.club.selectClub).toHaveBeenCalledWith('club-b');
    expect(mockNavigation.navigate).not.toHaveBeenCalled();
    expect(contexts.push.completarDestino).not.toHaveBeenCalled();
  });

  it('descarta las de un club al que ya no pertenece', async () => {
    const { contexts } = await renderWithProviders(<Destino />, {
      push: { destinoPendiente: { clubUid: 'club-x', ref: { tipo: 'partido', uid: 'p1' } } },
    });
    expect(contexts.club.selectClub).not.toHaveBeenCalled();
    expect(contexts.push.completarDestino).toHaveBeenCalled();
  });

  it('si no puede cambiar de club, avisa y descarta', async () => {
    const selectClub = vi.fn(async () => {
      throw { code: 'unavailable' };
    });
    const { contexts } = await renderWithProviders(<Destino />, {
      club: { clubIds: ['club-a', 'club-b'], selectClub },
      push: { destinoPendiente: { clubUid: 'club-b', ref: { tipo: 'partido', uid: 'p1' } } },
    });
    await waitFor(() => expect(contexts.push.completarDestino).toHaveBeenCalled());
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error' }),
    );
  });

  it('cambia al rol que puede ver la entidad (solicitud con el entrenador activo)', async () => {
    const { contexts } = await renderWithProviders(<Destino />, {
      role: { roles: ['entrenador', 'coordinador'], activeRole: 'entrenador' },
      push: { destinoPendiente: { clubUid: 'club-a', ref: { tipo: 'solicitud', uid: 'u-9' } } },
    });
    expect(contexts.role.setActiveRole).toHaveBeenCalledWith('coordinador');
    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });
});

describe('Deep links de entidades', () => {
  it('los de una entidad van a PushContext; el resto, a React Navigation', async () => {
    const abrirEnlace = vi.fn();
    const linking = crearLinking(abrirEnlace);
    expoLinking.getInitialURL.mockResolvedValueOnce('futbolgestor://n/club-a/partido/p1');
    expect(await linking.getInitialURL()).toBeNull();
    expect(abrirEnlace).toHaveBeenCalledWith({
      clubUid: 'club-a',
      ref: { tipo: 'partido', uid: 'p1' },
    });
    expoLinking.getInitialURL.mockResolvedValueOnce('futbolgestor://otra');
    expect(await linking.getInitialURL()).toBe('futbolgestor://otra');
    expect(await linking.getInitialURL()).toBeNull();

    const listener = vi.fn();
    const quitar = linking.subscribe(listener);
    const onUrl = expoLinking.addEventListener.mock.calls[0]![1];
    onUrl({ url: 'futbolgestor://n/club-a/salud/s1' });
    onUrl({ url: 'futbolgestor://perfil' });
    expect(listener).toHaveBeenCalledWith('futbolgestor://perfil');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(abrirEnlace).toHaveBeenLastCalledWith({
      clubUid: 'club-a',
      ref: { tipo: 'salud', uid: 's1' },
    });
    quitar();
  });
});
