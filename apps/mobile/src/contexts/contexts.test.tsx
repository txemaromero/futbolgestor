import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { makeMiembro, makeProfile } from '../../test/utils/renderWithProviders';
import { __setDeviceLocales } from '../../test/mocks/expo-localization';
import { I18nProvider, useI18n } from '../i18n';
import type {
  Convocatoria,
  Entrenamiento,
  Miembro,
  Partido,
  Salud,
  Solicitud,
  UserProfile,
} from '../models';
import type { EventosRango } from '../services/eventos.service';
import * as authService from '../services/auth.service';
import * as clubService from '../services/club.service';
import * as notificationsService from '../services/notifications.service';
import * as userService from '../services/user.service';
import { AuthProvider, useAuth } from './AuthContext';
import { ClubProvider, useClub, useSessionGate } from './ClubContext';
import {
  NOTIFICATION_DURATION_MS,
  NotificationProvider,
  useNotifications,
} from './NotificationContext';
import { RoleProvider, useRole } from './RoleContext';

type Listener<T> = (value: T) => void;
const listeners: {
  auth?: Listener<authService.AuthUser | null>;
  profile?: Listener<UserProfile | null>;
  miembro?: Listener<Miembro | null>;
  solicitud?: Listener<Solicitud | null>;
  unread?: Listener<number>;
  eventos?: Listener<EventosRango>;
  convocatorias?: Listener<Convocatoria[]>;
  salud?: Listener<Salud[]>;
} = {};

vi.mock('../services/auth.service', () => ({
  subscribeAuthState: vi.fn((cb: Listener<authService.AuthUser | null>) => {
    listeners.auth = cb;
    return vi.fn();
  }),
  signIn: vi.fn(async () => undefined),
  signUp: vi.fn(async () => undefined),
  signOut: vi.fn(async () => undefined),
  fijarIdiomaCorreos: vi.fn(),
  reloadCurrentUser: vi.fn(async () => ({
    uid: 'u-1',
    email: 'ana@test.local',
    emailVerified: true,
  })),
}));
vi.mock('../services/user.service', () => ({
  ensureUserProfile: vi.fn(async () => undefined),
  subscribeUserProfile: vi.fn((_uid: string, cb: Listener<UserProfile | null>) => {
    listeners.profile = cb;
    return vi.fn();
  }),
  updateUserProfile: vi.fn(async () => undefined),
}));
vi.mock('../services/club.service', () => ({
  subscribeMiembro: vi.fn((_c: string, _u: string, cb: Listener<Miembro | null>) => {
    listeners.miembro = cb;
    return vi.fn();
  }),
  subscribeSolicitud: vi.fn((_c: string, _u: string, cb: Listener<Solicitud | null>) => {
    listeners.solicitud = cb;
    return vi.fn();
  }),
  subscribeClub: vi.fn(() => vi.fn()),
  subscribeTemporada: vi.fn(() => vi.fn()),
}));
vi.mock('../services/notifications.service', () => ({
  subscribeUnreadCount: vi.fn((_uid: string, cb: Listener<number>) => {
    listeners.unread = cb;
    return vi.fn();
  }),
}));

vi.mock('../services/eventos.service', () => ({
  subscribeEventos: vi.fn(
    (_c: string, _a: unknown, _d: Date, _h: Date, cb: Listener<EventosRango>) => {
      listeners.eventos = cb;
      return vi.fn();
    },
  ),
}));

vi.mock('../services/convocatorias.service', () => ({
  subscribeMisConvocatorias: vi.fn(
    (_c: string, _j: unknown, _d: Date, cb: Listener<Convocatoria[]>) => {
      listeners.convocatorias = cb;
      return vi.fn();
    },
  ),
}));
vi.mock('../services/salud.service', () => ({
  subscribeSaludSinRevisar: vi.fn((_c: string, _a: unknown, cb: Listener<Salud[]>) => {
    listeners.salud = cb;
    return vi.fn();
  }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nProvider>
    <AuthProvider>
      <ClubProvider>
        <RoleProvider>
          <NotificationProvider>{children}</NotificationProvider>
        </RoleProvider>
      </ClubProvider>
    </AuthProvider>
  </I18nProvider>
);

const useAll = () => ({
  auth: useAuth(),
  club: useClub(),
  role: useRole(),
  gate: useSessionGate(),
  notifications: useNotifications(),
});

const user = { uid: 'u-1', email: 'ana@test.local', emailVerified: true };

describe('AuthContext + ClubContext: recorrido de la máquina de estados', () => {
  it('restoring → signed_out → signing_in → signed_in → listo', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    expect(result.current.gate).toBe('restoring');

    await act(async () => listeners.auth?.(null));
    expect(result.current.gate).toBe('signed_out');

    let pending: Promise<void> | undefined;
    await act(async () => {
      pending = result.current.auth.signIn('ana@test.local', 'Secreta1234');
    });
    expect(authService.signIn).toHaveBeenCalledWith('ana@test.local', 'Secreta1234');
    await act(async () => pending);

    await act(async () => listeners.auth?.(user));
    expect(userService.ensureUserProfile).toHaveBeenCalledWith(user);
    expect(result.current.gate).toBe('cargando');

    await act(async () => listeners.profile?.(makeProfile()));
    expect(result.current.gate).toBe('cargando');
    expect(clubService.subscribeMiembro).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      expect.any(Function),
      expect.any(Function),
    );

    await act(async () => {
      listeners.miembro?.(
        makeMiembro({ roles: ['coordinador', 'entrenador'], equipos_entrenador: ['eq-1'] }),
      );
      listeners.solicitud?.(null);
    });
    expect(result.current.gate).toBe('listo');
    expect(result.current.role.activeRole).toBe('coordinador');
    expect(result.current.role.visibleTeams).toBe('all');
  });

  it('un login fallido vuelve a signed_out y propaga el error', async () => {
    vi.mocked(authService.signIn).mockRejectedValueOnce(new Error('mal'));
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.(null));
    await act(async () => {
      await expect(result.current.auth.signIn('a@b.co', 'x')).rejects.toThrow('mal');
    });
    expect(result.current.gate).toBe('signed_out');
  });

  it('email sin verificar, sin club y solicitud pendiente', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.({ ...user, emailVerified: false }));
    expect(result.current.gate).toBe('email_no_verificado');

    await act(async () => listeners.auth?.(user));
    await act(async () =>
      listeners.profile?.(makeProfile({ club_activo_uid: undefined, club_ids: [] })),
    );
    expect(result.current.gate).toBe('sin_club');

    await act(async () => listeners.profile?.(makeProfile()));
    await act(async () => {
      listeners.miembro?.(null);
      listeners.solicitud?.({ estado: 'pendiente' } as Solicitud);
    });
    expect(result.current.gate).toBe('pendiente_aprobacion');
  });

  it('el rol activo del perfil se respeta y el jugador ve solo sus equipos', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.(user));
    await act(async () => listeners.profile?.(makeProfile({ rol_activo: 'jugador' })));
    await act(async () => {
      listeners.miembro?.(
        makeMiembro({
          roles: ['entrenador', 'jugador'],
          equipos_entrenador: ['eq-9'],
          equipos_jugador: ['eq-1'],
        }),
      );
      listeners.solicitud?.(null);
    });
    expect(result.current.role.activeRole).toBe('jugador');
    expect(result.current.role.visibleTeams).toEqual(['eq-1']);
    await act(async () => result.current.role.setActiveRole('entrenador'));
    expect(userService.updateUserProfile).toHaveBeenCalledWith('u-1', { rol_activo: 'entrenador' });
    await act(async () => result.current.club.selectClub('club-b'));
    expect(userService.updateUserProfile).toHaveBeenCalledWith('u-1', {
      club_activo_uid: 'club-b',
    });
  });

  it('refreshUser recarga el usuario y sincroniza el perfil', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.({ ...user, emailVerified: false }));
    await act(async () => {
      await result.current.auth.refreshUser();
    });
    expect(result.current.auth.user?.emailVerified).toBe(true);
    expect(userService.ensureUserProfile).toHaveBeenLastCalledWith(user);
  });
});

describe('AuthContext: idioma de los correos de Firebase (BL-27)', () => {
  it('sigue al de la app: el del dispositivo y, después, el elegido en el perfil', async () => {
    __setDeviceLocales(['en-GB']);
    vi.mocked(authService.fijarIdiomaCorreos).mockClear();
    const { result } = await renderHook(() => ({ auth: useAuth(), i18n: useI18n() }), {
      wrapper,
    });
    expect(authService.fijarIdiomaCorreos).toHaveBeenLastCalledWith('en');

    await act(async () => result.current.i18n.setPreference('es'));
    expect(authService.fijarIdiomaCorreos).toHaveBeenLastCalledWith('es');

    await act(async () => result.current.i18n.setPreference(null));
    expect(authService.fijarIdiomaCorreos).toHaveBeenLastCalledWith('en');
  });
});

describe('NotificationContext (§12 inline)', () => {
  it('muestra un aviso y lo oculta solo tras unos segundos', async () => {
    vi.useFakeTimers();
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () =>
      result.current.notifications.showProfileNotification({
        kind: 'success',
        messageKey: 'profile.saved',
      }),
    );
    expect(result.current.notifications.activeNotification).toMatchObject({
      kind: 'success',
      messageKey: 'profile.saved',
    });
    await act(async () => vi.advanceTimersByTime(NOTIFICATION_DURATION_MS));
    expect(result.current.notifications.activeNotification).toBeNull();
    vi.useRealTimers();
  });

  it('se puede cerrar a mano', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () =>
      result.current.notifications.showProfileNotification({
        kind: 'error',
        messageKey: 'errors.network',
      }),
    );
    await act(async () => result.current.notifications.dismissNotification());
    expect(result.current.notifications.activeNotification).toBeNull();
  });

  it('avisa cuando llegan notificaciones nuevas a la bandeja (no en la primera lectura)', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.(user));
    expect(notificationsService.subscribeUnreadCount).toHaveBeenCalled();
    await act(async () => listeners.unread?.(2));
    expect(result.current.notifications.unreadCount).toBe(2);
    expect(result.current.notifications.activeNotification).toBeNull();
    await act(async () => listeners.unread?.(3));
    expect(result.current.notifications.activeNotification).toMatchObject({
      messageKey: 'notifications.unread',
      params: { count: 3 },
    });
  });

  it('avisa al usuario cuando lo añaden o lo quitan de un equipo (CU-06)', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.(user));
    await act(async () => listeners.profile?.(makeProfile()));
    await act(async () => listeners.miembro?.(makeMiembro({ equipos_jugador: [] })));
    expect(result.current.notifications.activeNotification).toBeNull();
    await act(async () => listeners.miembro?.(makeMiembro({ equipos_jugador: ['eq-1'] })));
    expect(result.current.notifications.activeNotification).toMatchObject({
      messageKey: 'notifications.asignado',
      params: { count: 1 },
    });
    await act(async () => listeners.miembro?.(makeMiembro({ equipos_jugador: [] })));
    expect(result.current.notifications.activeNotification).toMatchObject({
      messageKey: 'notifications.desasignado',
      params: { count: 1 },
    });
  });
  it('avisa de cambios de última hora y cancelaciones en sus equipos (Journey 2)', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.(user));
    await act(async () => listeners.profile?.(makeProfile({ rol_activo: 'jugador' })));
    await act(async () => listeners.miembro?.(makeMiembro({ equipos_jugador: ['eq-1'] })));
    const base = {
      uid: 'e1',
      equipo_uid: 'eq-1',
      temporada_uid: 't',
      fecha_inicio: new Date(2026, 2, 12, 18),
      fecha_fin: new Date(2026, 2, 12, 19, 30),
      lugar: 'Campo 1',
      recurso_uids: [],
      estado: 'programado',
      actualizado_por: 'u-coach',
    } as unknown as Entrenamiento;
    const partido = {
      ...base,
      uid: 'p1',
      rival: 'CD Rival',
      configuracion: { partes: 2, minutos_por_parte: 25 },
    } as unknown as Partido;
    // Primera lectura: no avisa.
    await act(async () => listeners.eventos?.({ entrenamientos: [base], partidos: [partido] }));
    expect(result.current.notifications.activeNotification).toBeNull();
    // Cambio de última hora del entrenamiento.
    await act(async () =>
      listeners.eventos?.({
        entrenamientos: [{ ...base, cambio_importante_en: new Date(2026, 2, 11, 10) }],
        partidos: [partido],
      }),
    );
    expect(result.current.notifications.activeNotification).toMatchObject({
      kind: 'warning',
      messageKey: 'notifications.cambioUltimaHora',
      params: { titulo: 'Entrenamiento' },
    });
    // Cancelación del partido.
    await act(async () =>
      listeners.eventos?.({
        entrenamientos: [{ ...base, cambio_importante_en: new Date(2026, 2, 11, 10) }],
        partidos: [{ ...partido, estado: 'cancelado' }],
      }),
    );
    expect(result.current.notifications.activeNotification).toMatchObject({
      messageKey: 'notifications.eventoCancelado',
      params: { titulo: 'vs CD Rival' },
    });
  });
  it('una serie cancelada de una vez da un solo aviso con cuántos y desde cuándo (BL-11)', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.(user));
    await act(async () => listeners.profile?.(makeProfile({ rol_activo: 'jugador' })));
    await act(async () => listeners.miembro?.(makeMiembro({ equipos_jugador: ['eq-1'] })));
    const sesion = (uid: string, dia: number) =>
      ({
        uid,
        equipo_uid: 'eq-1',
        temporada_uid: 't',
        titulo: 'Técnica',
        fecha_inicio: new Date(2026, 2, dia, 18),
        fecha_fin: new Date(2026, 2, dia, 19, 30),
        lugar: 'Campo 1',
        recurso_uids: [],
        estado: 'programado',
        serie_uid: 's1',
        actualizado_por: 'u-coach',
      }) as unknown as Entrenamiento;
    const serie = [sesion('s1', 11), sesion('s1-002', 18)];
    await act(async () => listeners.eventos?.({ entrenamientos: serie, partidos: [] }));
    const cancelacion = { desde_uid: 's1', desde: new Date(2026, 2, 11, 18), total: 4 };
    await act(async () =>
      listeners.eventos?.({
        entrenamientos: serie.map((e) => ({
          ...e,
          estado: 'cancelado' as const,
          cancelacion_serie: cancelacion,
        })),
        partidos: [],
      }),
    );
    expect(result.current.notifications.activeNotification).toMatchObject({
      kind: 'warning',
      messageKey: 'notifications.serieCancelada',
      params: { titulo: 'Técnica', count: 4 },
    });
    expect(
      (result.current.notifications.activeNotification?.params as { fecha?: string }).fecha,
    ).toMatch(/11/);
  });
  it('avisa de convocatorias nuevas, editadas y canceladas del jugador (§12)', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.(user));
    await act(async () => listeners.profile?.(makeProfile({ rol_activo: 'jugador' })));
    await act(async () => listeners.miembro?.(makeMiembro({ equipos_jugador: ['eq-1'] })));
    const conv = (estado: string, ms: number) =>
      ({
        uid: 'c1',
        evento_tipo: 'partido',
        titulo: 'CD Rival',
        fecha_evento: new Date(2026, 2, 14, 10),
        estado,
        actualizado_en: new Date(ms),
        actualizado_por: 'u-coach',
      }) as unknown as Convocatoria;
    await act(async () => listeners.convocatorias?.([]));
    await act(async () => listeners.convocatorias?.([conv('publicada', 1)]));
    expect(result.current.notifications.activeNotification).toMatchObject({
      kind: 'info',
      messageKey: 'notifications.convocatoriaNueva',
      params: { titulo: 'vs CD Rival' },
    });
    await act(async () => listeners.convocatorias?.([conv('publicada', 2)]));
    expect(result.current.notifications.activeNotification).toMatchObject({
      messageKey: 'notifications.convocatoriaEditada',
    });
    await act(async () => listeners.convocatorias?.([conv('cancelada', 3)]));
    expect(result.current.notifications.activeNotification).toMatchObject({
      kind: 'warning',
      messageKey: 'notifications.convocatoriaCancelada',
    });
  });

  it('escala al coordinador las lesiones nuevas sin revisar (§8.5)', async () => {
    const { result } = await renderHook(useAll, { wrapper });
    await act(async () => listeners.auth?.(user));
    await act(async () => listeners.profile?.(makeProfile({ rol_activo: 'coordinador' })));
    await act(async () => listeners.miembro?.(makeMiembro({ roles: ['coordinador'] })));
    const s = (uid: string) => ({ uid, creado_por: 'u-asist' }) as unknown as Salud;
    await act(async () => listeners.salud?.([s('a')]));
    expect(result.current.notifications.activeNotification).toBeNull();
    await act(async () => listeners.salud?.([s('a'), s('b')]));
    expect(result.current.notifications.activeNotification).toMatchObject({
      kind: 'warning',
      messageKey: 'notifications.lesionPendiente',
      params: { count: 1 },
    });
  });
});
