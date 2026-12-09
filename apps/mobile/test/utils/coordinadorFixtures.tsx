/** Utilidades de render de las pantallas del coordinador (ver `coordinadorDatos.ts`). */
import type { ReactElement } from 'react';

import { TemporadaSeleccionProvider } from '../../src/coordinator/TemporadaSeleccion';
import { mockNavigation } from '../mocks/libraries';
import { clubFixture } from './coordinadorDatos';
import { makeMiembro, renderWithProviders, type ProviderOverrides } from './renderWithProviders';

export { clubFixture, datos, resetDatos, useClubDataMock } from './coordinadorDatos';

/**
 * Props de pantalla de la pila de Gestión (route + navigation). Se tipan como las de cualquier
 * pantalla para poder expandirlas (`{...screenProps('X')}`).
 */
export function screenProps(
  name: string,
  params?: Record<string, unknown>,
): { route: never; navigation: never } {
  return { route: { key: name, name, params } as never, navigation: mockNavigation as never };
}

/** Renderiza como coordinador del club de prueba, dentro de la temporada seleccionada. */
export function renderCoordinador(ui: ReactElement, overrides: ProviderOverrides = {}) {
  return renderWithProviders(<TemporadaSeleccionProvider>{ui}</TemporadaSeleccionProvider>, {
    ...overrides,
    club: {
      club: clubFixture,
      miembro: makeMiembro({ roles: ['coordinador'], persona_uid: 'p-coord' }),
      ...overrides.club,
    },
    role: { roles: ['coordinador'], activeRole: 'coordinador', ...overrides.role },
  });
}
