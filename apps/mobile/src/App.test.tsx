import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { localAuthMock, memoryStorage } from '../test/mocks/libraries';
import { __mockControls } from '../test/mocks/react-native.mjs';
import { makeMiembro, makeProfile } from '../test/utils/renderWithProviders';
import App from './App';
import type { Miembro, Rol, Solicitud, UserProfile } from './models';
import type { AuthUser } from './services/auth.service';
import { signOut } from './services/auth.service';

type Listener<T> = (value: T) => void;
const listeners: {
  auth?: Listener<AuthUser | null>;
  profile?: Listener<UserProfile | null>;
  miembro?: Listener<Miembro | null>;
  solicitud?: Listener<Solicitud | null>;
} = {};

vi.mock('./services/auth.service', () => ({
  subscribeAuthState: vi.fn((cb: Listener<AuthUser | null>) => {
    listeners.auth = cb;
    return vi.fn();
  }),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  fijarIdiomaCorreos: vi.fn(),
  reloadCurrentUser: vi.fn(),
  resendVerificationEmail: vi.fn(),
  requestPasswordReset: vi.fn(),
  changePassword: vi.fn(),
}));
vi.mock('./services/user.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./services/user.service')>()),
  ensureUserProfile: vi.fn(async () => undefined),
  subscribeUserProfile: vi.fn((_uid: string, cb: Listener<UserProfile | null>) => {
    listeners.profile = cb;
    return vi.fn();
  }),
  updateUserProfile: vi.fn(async () => undefined),
}));
vi.mock('./services/club.service', () => ({
  subscribeMiembro: vi.fn((_c: string, _u: string, cb: Listener<Miembro | null>) => {
    listeners.miembro = cb;
    return vi.fn();
  }),
  subscribeSolicitud: vi.fn((_c: string, _u: string, cb: Listener<Solicitud | null>) => {
    listeners.solicitud = cb;
    return vi.fn();
  }),
  subscribeClub: vi.fn((_c: string, cb: Listener<unknown>) => {
    cb({ uid: 'club-a', nombre: 'Club A' });
    return vi.fn();
  }),
  subscribeTemporada: vi.fn(() => vi.fn()),
  getClubName: vi.fn(async () => 'Club A'),
}));
vi.mock('./services/notifications.service', () => ({ subscribeUnreadCount: vi.fn(() => vi.fn()) }));

const user: AuthUser = { uid: 'u-1', email: 'ana@test.local', emailVerified: true };

/** Ajustes de este dispositivo (`ajustes.service`): introducción vista, biometría, salida. */
const ajuste = (clave: string, valor: string) =>
  memoryStorage.set(`futbolgestor:ajustes:${clave}`, valor);
const introduccionVista = (rol: Rol) => ajuste(`introduccion:u-1:${rol}`, 'si');

async function signInAs(
  profile: UserProfile,
  miembro: Miembro | null,
  solicitud: Solicitud | null = null,
) {
  await act(async () => listeners.auth?.(user));
  await act(async () => listeners.profile?.(profile));
  await act(async () => {
    listeners.miembro?.(miembro);
    listeners.solicitud?.(solicitud);
  });
}

describe('App: navegación según el subestado de la sesión (HP-01, HP-02)', () => {
  it('arranca restaurando la sesión y sin usuario muestra el login', async () => {
    await render(<App />);
    expect(screen.getByTestId('screen-splash')).toBeOnTheScreen();
    await act(async () => listeners.auth?.(null));
    expect(screen.getByTestId('screen-login')).toBeOnTheScreen();
  });

  it('email sin verificar → pantalla de verificación', async () => {
    await render(<App />);
    await act(async () => listeners.auth?.({ ...user, emailVerified: false }));
    expect(screen.getByTestId('screen-verify-email')).toBeOnTheScreen();
  });

  it('sin club → onboarding (crear o unirse)', async () => {
    await render(<App />);
    await act(async () => listeners.auth?.(user));
    await act(async () =>
      listeners.profile?.(makeProfile({ club_activo_uid: undefined, club_ids: [] })),
    );
    expect(screen.getByTestId('screen-club-onboarding')).toBeOnTheScreen();
  });

  it('solicitud pendiente → perfil pendiente; bloqueado → perfil bloqueado', async () => {
    await render(<App />);
    await signInAs(makeProfile(), null, { estado: 'pendiente' } as Solicitud);
    expect(screen.getByTestId('screen-locked-pendiente')).toBeOnTheScreen();
    await act(async () => listeners.miembro?.(makeMiembro({ estado: 'bloqueado' })));
    expect(screen.getByTestId('screen-locked-bloqueado')).toBeOnTheScreen();
  });

  it('perfil incompleto → completar perfil', async () => {
    await render(<App />);
    await signInAs(makeProfile({ perfil_completo: false }), makeMiembro());
    expect(screen.getByTestId('screen-profile-completion')).toBeOnTheScreen();
  });

  it.each([
    ['coordinador', 'Panel del club'],
    ['entrenador', 'Panel del entrenador'],
    ['ayudante', 'Panel del ayudante'],
    ['jugador', 'Mi panel'],
    ['familiar', 'Panel familiar'],
  ] as const)('listo con rol %s → panel de su rol', async (rol, titulo) => {
    introduccionVista(rol);
    await render(<App />);
    await signInAs(makeProfile({ rol_activo: rol }), makeMiembro({ roles: [rol] }));
    expect(screen.getByTestId('signed-in-panel')).toBeOnTheScreen();
    expect(screen.getByText('Hola, Ana')).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByText(titulo)).toBeOnTheScreen());
  });
});

describe('App: idioma del perfil (HP-05)', () => {
  it('aplica el idioma elegido en el perfil a toda la interfaz', async () => {
    introduccionVista('jugador');
    await render(<App />);
    await signInAs(makeProfile({ idioma: 'en', rol_activo: 'jugador' }), makeMiembro());
    await waitFor(() => expect(screen.getByText('My dashboard')).toBeOnTheScreen());
    expect(screen.getByText('Hi, Ana')).toBeOnTheScreen();
  });
});

describe('App: introducción de primer uso (§10, Fase 12)', () => {
  it('la primera vez con un rol enseña tres pantallas; al empezar, el panel y no vuelve a salir', async () => {
    await render(<App />);
    await signInAs(makeProfile({ rol_activo: 'jugador' }), makeMiembro({ roles: ['jugador'] }));
    await waitFor(() => expect(screen.getByTestId('screen-introduccion')).toBeOnTheScreen());
    expect(screen.getByTestId('introduccion-paso-1')).toBeOnTheScreen();
    expect(screen.getByText('Confirma en un toque')).toBeOnTheScreen();
    expect(screen.getByLabelText('Paso 1 de 3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('btn-introduccion-siguiente'));
    expect(screen.getByTestId('introduccion-paso-2')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('btn-introduccion-anterior'));
    expect(screen.getByTestId('introduccion-paso-1')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('btn-introduccion-siguiente'));
    await fireEvent.press(screen.getByTestId('btn-introduccion-siguiente'));
    expect(screen.getByTestId('introduccion-paso-3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('btn-introduccion-empezar'));
    await waitFor(() => expect(screen.getByTestId('signed-in-panel')).toBeOnTheScreen());
    expect(memoryStorage.get('futbolgestor:ajustes:introduccion:u-1:jugador')).toBe('si');
  });

  it('«Saltar» la cierra; con otro rol vuelve a salir la suya', async () => {
    introduccionVista('jugador');
    await render(<App />);
    await signInAs(
      makeProfile({ rol_activo: 'entrenador' }),
      makeMiembro({ roles: ['entrenador', 'jugador'] }),
    );
    await waitFor(() => expect(screen.getByText('Planifica la semana')).toBeOnTheScreen());
    await fireEvent.press(screen.getByTestId('btn-introduccion-saltar'));
    await waitFor(() => expect(screen.getByTestId('signed-in-panel')).toBeOnTheScreen());
  });
});

describe('App: bloqueo con biometría (§14, Fase 12)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('al arrancar con la sesión guardada y la biometría activada, se bloquea y pide la huella', async () => {
    introduccionVista('jugador');
    ajuste('biometria:u-1', 'si');
    await render(<App />);
    await signInAs(makeProfile({ rol_activo: 'jugador' }), makeMiembro({ roles: ['jugador'] }));
    await waitFor(() => expect(localAuthMock.authenticate).toHaveBeenCalled());
    // La huella se acepta: la pantalla de bloqueo desaparece y el panel sigue montado.
    await waitFor(() => expect(screen.queryByTestId('screen-bloqueo')).toBeNull());
    expect(screen.getByTestId('signed-in-panel')).toBeOnTheScreen();
  });

  it('si la huella falla se queda bloqueada, con el error y la opción de cerrar sesión', async () => {
    introduccionVista('jugador');
    ajuste('biometria:u-1', 'si');
    localAuthMock.authenticate.mockResolvedValue({ success: false, error: 'lockout' });
    await render(<App />);
    await signInAs(makeProfile({ rol_activo: 'jugador' }), makeMiembro({ roles: ['jugador'] }));
    await waitFor(() => expect(screen.getByTestId('bloqueo-error')).toBeOnTheScreen());
    expect(screen.getByText('futbolgestor está bloqueada')).toBeOnTheScreen();
    expect(
      screen.getByText('No se ha podido comprobar tu identidad. Inténtalo de nuevo.'),
    ).toBeOnTheScreen();
    // Cancelar no muestra error.
    localAuthMock.authenticate.mockResolvedValue({ success: false, error: 'user_cancel' });
    await fireEvent.press(screen.getByTestId('btn-desbloquear'));
    expect(screen.queryByTestId('bloqueo-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('btn-bloqueo-cerrar-sesion'));
    expect(signOut).toHaveBeenCalled();
  });

  it('se bloquea al volver tras más de 5 minutos en segundo plano, no antes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = new Date(2026, 11, 5, 10, 0);
    vi.setSystemTime(t0);
    introduccionVista('jugador');
    ajuste('biometria:u-1', 'si');
    ajuste('salida-segundo-plano', String(t0.getTime() - 60_000));
    await render(<App />);
    await signInAs(makeProfile({ rol_activo: 'jugador' }), makeMiembro({ roles: ['jugador'] }));
    await waitFor(() => expect(screen.getByTestId('signed-in-panel')).toBeOnTheScreen());
    expect(screen.queryByTestId('screen-bloqueo')).toBeNull();

    await act(async () => __mockControls.emitAppState('background'));
    vi.setSystemTime(new Date(t0.getTime() + 4 * 60_000));
    await act(async () => __mockControls.emitAppState('active'));
    expect(screen.queryByTestId('screen-bloqueo')).toBeNull();

    localAuthMock.authenticate.mockResolvedValue({ success: false, error: 'user_cancel' });
    await act(async () => __mockControls.emitAppState('background'));
    vi.setSystemTime(new Date(t0.getTime() + 10 * 60_000));
    await act(async () => __mockControls.emitAppState('active'));
    expect(screen.getByTestId('screen-bloqueo')).toBeOnTheScreen();
    expect(memoryStorage.get('futbolgestor:ajustes:salida-segundo-plano')).toBe(
      String(t0.getTime() + 4 * 60_000),
    );
  });

  it('entrar con la contraseña no bloquea aunque la biometría esté activada', async () => {
    introduccionVista('jugador');
    ajuste('biometria:u-1', 'si');
    await render(<App />);
    await act(async () => listeners.auth?.(null));
    await signInAs(makeProfile({ rol_activo: 'jugador' }), makeMiembro({ roles: ['jugador'] }));
    await waitFor(() => expect(screen.getByTestId('signed-in-panel')).toBeOnTheScreen());
    expect(screen.queryByTestId('screen-bloqueo')).toBeNull();
    expect(localAuthMock.authenticate).not.toHaveBeenCalled();
  });

  it('sin huella registrada en el dispositivo no se bloquea', async () => {
    introduccionVista('jugador');
    ajuste('biometria:u-1', 'si');
    localAuthMock.enrolled.mockResolvedValue(false);
    await render(<App />);
    await signInAs(makeProfile({ rol_activo: 'jugador' }), makeMiembro({ roles: ['jugador'] }));
    await waitFor(() => expect(screen.getByTestId('signed-in-panel')).toBeOnTheScreen());
    expect(screen.queryByTestId('screen-bloqueo')).toBeNull();
  });
});
