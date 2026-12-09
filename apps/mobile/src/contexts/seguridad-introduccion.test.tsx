import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { localAuthMock, memoryStorage } from '../../test/mocks/libraries';
import { makeContexts } from '../../test/utils/renderWithProviders';
import { I18nProvider } from '../i18n';
import { AuthContext } from './AuthContext';
import { BloqueoProvider, useBloqueo } from './BloqueoContext';
import { IntroduccionProvider, useIntroduccion } from './IntroduccionContext';
import { RoleContext } from './RoleContext';

function envoltorio(overrides: Parameters<typeof makeContexts>[0] = {}) {
  const contexts = makeContexts(overrides);
  return function Envoltorio({ children }: { children: ReactNode }) {
    return (
      <I18nProvider>
        <AuthContext.Provider value={contexts.auth}>
          <RoleContext.Provider value={contexts.role}>
            <BloqueoProvider>
              <IntroduccionProvider>{children}</IntroduccionProvider>
            </BloqueoProvider>
          </RoleContext.Provider>
        </AuthContext.Provider>
      </I18nProvider>
    );
  };
}

describe('BloqueoContext: activar y desactivar la biometría (ADR-0066)', () => {
  it('activarla pide identificarse y la guarda para este usuario; desactivarla la borra', async () => {
    const { result } = await renderHook(() => useBloqueo(), { wrapper: envoltorio() });
    await waitFor(() => expect(result.current.disponible).toBe(true));
    expect(result.current.activada).toBe(false);

    await act(async () => {
      expect(await result.current.cambiarBiometria(true)).toBe('ok');
    });
    expect(localAuthMock.authenticate).toHaveBeenCalledWith(
      expect.objectContaining({ promptMessage: 'Confirma que eres tú para activar el bloqueo' }),
    );
    expect(memoryStorage.get('futbolgestor:ajustes:biometria:u-1')).toBe('si');
    expect(result.current.activada).toBe(true);

    await act(async () => {
      expect(await result.current.cambiarBiometria(false)).toBe('ok');
    });
    expect(memoryStorage.has('futbolgestor:ajustes:biometria:u-1')).toBe(false);
    expect(result.current.activada).toBe(false);
  });

  it('si se cancela la identificación, no se activa', async () => {
    localAuthMock.authenticate.mockResolvedValue({ success: false, error: 'user_cancel' });
    const { result } = await renderHook(() => useBloqueo(), { wrapper: envoltorio() });
    await waitFor(() => expect(result.current.disponible).toBe(true));
    await act(async () => {
      expect(await result.current.cambiarBiometria(true)).toBe('cancelado');
    });
    expect(memoryStorage.has('futbolgestor:ajustes:biometria:u-1')).toBe(false);
  });

  it('sin sesión no hay nada que activar', async () => {
    const { result } = await renderHook(() => useBloqueo(), {
      wrapper: envoltorio({ auth: { user: null, status: 'signed_out' } }),
    });
    await act(async () => {
      expect(await result.current.cambiarBiometria(true)).toBe('fallo');
    });
    expect(result.current.bloqueada).toBe(false);
  });

  it('el método del dispositivo: cara si es lo que ofrece', async () => {
    localAuthMock.tipos.mockResolvedValue([2]);
    const { result } = await renderHook(() => useBloqueo(), { wrapper: envoltorio() });
    await waitFor(() => expect(result.current.metodo).toBe('cara'));
  });
});

describe('IntroduccionContext (ADR-0067)', () => {
  it('pendiente la primera vez; al completarla, no; «Ver la introducción» la vuelve a pedir', async () => {
    const { result } = await renderHook(() => useIntroduccion(), { wrapper: envoltorio() });
    await waitFor(() => expect(result.current.pendiente).toBe(true));
    expect(result.current.rol).toBe('jugador');
    await act(async () => result.current.completar());
    expect(result.current.pendiente).toBe(false);
    expect(memoryStorage.get('futbolgestor:ajustes:introduccion:u-1:jugador')).toBe('si');
    await act(async () => result.current.repetir());
    expect(result.current.pendiente).toBe(true);
    expect(memoryStorage.has('futbolgestor:ajustes:introduccion:u-1:jugador')).toBe(false);
  });

  it('sin rol activo no hay introducción', async () => {
    const { result } = await renderHook(() => useIntroduccion(), {
      wrapper: envoltorio({ role: { activeRole: null, roles: [] } }),
    });
    expect(result.current.pendiente).toBe(false);
    await act(async () => result.current.completar());
    await act(async () => result.current.repetir());
    expect(memoryStorage.size).toBe(0);
  });
});
