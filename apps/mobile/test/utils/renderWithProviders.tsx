import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

import { AuthContext, type AuthContextValue } from '../../src/contexts/AuthContext';
import { BloqueoContext, SIN_BLOQUEO, type BloqueoValue } from '../../src/contexts/BloqueoContext';
import { ClubContext, type ClubContextValue } from '../../src/contexts/ClubContext';
import {
  ConnectivityContext,
  SIN_PROVEEDOR,
  type ConnectivityContextValue,
} from '../../src/contexts/ConnectivityContext';
import {
  IntroduccionContext,
  SIN_INTRODUCCION,
  type IntroduccionValue,
} from '../../src/contexts/IntroduccionContext';
import {
  NotificationContext,
  type NotificationContextValue,
} from '../../src/contexts/NotificationContext';
import { PushContext, type PushContextValue } from '../../src/contexts/PushContext';
import { RoleContext, type RoleContextValue } from '../../src/contexts/RoleContext';
import { I18nProvider } from '../../src/i18n';
import type { Miembro, UserProfile } from '../../src/models';
import { ThemeProvider } from '../../src/ui/theme';

/** Perfil de usuario de prueba con valores por defecto razonables. */
export function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'u-1',
    email: 'ana@test.local',
    nombre: 'Ana',
    apellidos: 'García',
    idioma: null,
    tema: 'system',
    club_ids: ['club-a'],
    club_activo_uid: 'club-a',
    perfil_completo: true,
    email_verificado: true,
    biometria_activada: false,
    preferencias_notificacion: {
      convocatorias: true,
      cambios_evento: true,
      respuestas: true,
      salud: true,
      recordatorios: true,
      partidos: true,
    },
    creado_en: null,
    actualizado_en: null,
    ...overrides,
  };
}

export function makeMiembro(overrides: Partial<Miembro> = {}): Miembro {
  return {
    uid: 'u-1',
    persona_uid: 'p-1',
    roles: ['jugador'],
    estado: 'activo',
    equipos_entrenador: [],
    equipos_ayudante: [],
    equipos_jugador: ['eq-1'],
    jugadores_tutelados: [],
    equipos_familiar: [],
    creado_en: null,
    creado_por: 'seed',
    actualizado_en: null,
    actualizado_por: 'seed',
    eliminado_en: null,
    eliminado_por: null,
    ...overrides,
  };
}

export interface ProviderOverrides {
  auth?: Partial<AuthContextValue>;
  club?: Partial<ClubContextValue>;
  role?: Partial<RoleContextValue>;
  notifications?: Partial<NotificationContextValue>;
  push?: Partial<PushContextValue>;
  connectivity?: Partial<ConnectivityContextValue>;
  bloqueo?: Partial<BloqueoValue>;
  introduccion?: Partial<IntroduccionValue>;
}

export function makeContexts(overrides: ProviderOverrides = {}) {
  const auth: AuthContextValue = {
    status: 'signed_in',
    user: { uid: 'u-1', email: 'ana@test.local', emailVerified: true },
    profile: makeProfile(),
    signIn: vi.fn(async () => undefined),
    signUp: vi.fn(async () => undefined),
    signOut: vi.fn(async () => undefined),
    refreshUser: vi.fn(async () => ({ uid: 'u-1', email: 'ana@test.local', emailVerified: true })),
    ...overrides.auth,
  };
  const club: ClubContextValue = {
    clubId: 'club-a',
    clubIds: ['club-a'],
    club: null,
    miembro: makeMiembro(),
    solicitud: null,
    temporada: null,
    selectClub: vi.fn(async () => undefined),
    ...overrides.club,
  };
  const role: RoleContextValue = {
    roles: ['jugador'],
    activeRole: 'jugador',
    visibleTeams: ['eq-1'],
    setActiveRole: vi.fn(async () => undefined),
    ...overrides.role,
  };
  const notifications: NotificationContextValue = {
    activeNotification: null,
    showProfileNotification: vi.fn(),
    dismissNotification: vi.fn(),
    unreadCount: 0,
    ...overrides.notifications,
  };
  const push: PushContextValue = {
    permiso: 'concedido',
    pospuesto: false,
    pedirPermiso: vi.fn(async () => undefined),
    posponer: vi.fn(),
    destinoPendiente: null,
    abrirEnlace: vi.fn(),
    completarDestino: vi.fn(),
    ...overrides.push,
  };
  // Con conexión y sin cola: las operaciones se envían al momento (los servicios, con vi.mock).
  const connectivity: ConnectivityContextValue = {
    ...SIN_PROVEEDOR,
    ejecutar: vi.fn(SIN_PROVEEDOR.ejecutar),
    ...overrides.connectivity,
  };
  // Sin biometría ni introducción pendiente (Fase 12), salvo que el test lo pida.
  const bloqueo: BloqueoValue = {
    ...SIN_BLOQUEO,
    desbloquear: vi.fn(async () => undefined),
    cambiarBiometria: vi.fn(async () => 'ok' as const),
    ...overrides.bloqueo,
  };
  const introduccion: IntroduccionValue = {
    ...SIN_INTRODUCCION,
    rol: role.activeRole,
    completar: vi.fn(async () => undefined),
    repetir: vi.fn(async () => undefined),
    ...overrides.introduccion,
  };
  return { auth, club, role, notifications, push, connectivity, bloqueo, introduccion };
}

/**
 * Renderiza con i18n (es por defecto), tema y contextos controlados. Devuelve también los
 * valores de los contextos para comprobar las acciones (signIn, showProfileNotification…).
 */
export async function renderWithProviders(ui: ReactElement, overrides: ProviderOverrides = {}) {
  const contexts = makeContexts(overrides);
  const result = await render(
    <I18nProvider>
      <AuthContext.Provider value={contexts.auth}>
        <ClubContext.Provider value={contexts.club}>
          <RoleContext.Provider value={contexts.role}>
            <ThemeProvider preference="light">
              <NotificationContext.Provider value={contexts.notifications}>
                <ConnectivityContext.Provider value={contexts.connectivity}>
                  <BloqueoContext.Provider value={contexts.bloqueo}>
                    <IntroduccionContext.Provider value={contexts.introduccion}>
                      <PushContext.Provider value={contexts.push}>{ui}</PushContext.Provider>
                    </IntroduccionContext.Provider>
                  </BloqueoContext.Provider>
                </ConnectivityContext.Provider>
              </NotificationContext.Provider>
            </ThemeProvider>
          </RoleContext.Provider>
        </ClubContext.Provider>
      </AuthContext.Provider>
    </I18nProvider>,
  );
  return { ...result, contexts };
}
