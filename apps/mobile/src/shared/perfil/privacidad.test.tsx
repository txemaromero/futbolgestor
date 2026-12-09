import { fireEvent, screen } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import { mockNavigation } from '../../../test/mocks/libraries';
import { renderWithProviders } from '../../../test/utils/renderWithProviders';
import { AppError } from '../../domain/errors';
import type { DatosExportacion } from '../../domain/rgpd/exportacion';
import { LegalScreen } from '../legal/LegalScreen';
import { recopilarMisDatos } from '../../services/exportacion.service';
import { compartirTexto } from '../../services/ficheros.service';
import { PrivacidadCard } from './PrivacidadCard';

vi.mock('../../services/exportacion.service', () => ({ recopilarMisDatos: vi.fn() }));
vi.mock('../../services/ficheros.service', () => ({
  compartirTexto: vi.fn(async () => undefined),
}));

const datos = (noDisponible: string[] = []): DatosExportacion => ({
  perfil: null,
  dispositivos: [],
  notificaciones: [],
  clubs: [],
  no_disponible: noDisponible,
});

describe('Privacidad y seguridad del Perfil (§14, Fase 12)', () => {
  it('sin huella ni cara registradas no ofrece el bloqueo y lo explica', async () => {
    await renderWithProviders(<PrivacidadCard />);
    expect(screen.getByTestId('biometria-no-disponible')).toBeOnTheScreen();
    expect(screen.queryByTestId('switch-biometria')).toBeNull();
  });

  it('activa la biometría y avisa; cancelar no avisa; si falla o no está, lo dice', async () => {
    const cambiarBiometria = vi.fn(async () => 'ok' as const);
    const { contexts } = await renderWithProviders(<PrivacidadCard />, {
      bloqueo: { disponible: true, metodo: 'cara', cambiarBiometria },
    });
    expect(screen.getByText('Bloquear con reconocimiento facial')).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('switch-biometria'), 'valueChange', true);
    expect(cambiarBiometria).toHaveBeenCalledWith(true);
    const avisos = vi.mocked(contexts.notifications.showProfileNotification);
    expect(avisos).toHaveBeenLastCalledWith({
      kind: 'success',
      messageKey: 'seguridad.biometriaActivada',
    });

    avisos.mockClear();
    vi.mocked(contexts.bloqueo.cambiarBiometria).mockResolvedValueOnce('cancelado');
    await fireEvent(screen.getByTestId('switch-biometria'), 'valueChange', true);
    expect(avisos).not.toHaveBeenCalled();

    vi.mocked(contexts.bloqueo.cambiarBiometria).mockResolvedValueOnce('no_disponible');
    await fireEvent(screen.getByTestId('switch-biometria'), 'valueChange', true);
    expect(avisos).toHaveBeenLastCalledWith({
      kind: 'warning',
      messageKey: 'bloqueo.errores.noDisponible',
    });
    vi.mocked(contexts.bloqueo.cambiarBiometria).mockResolvedValueOnce('fallo');
    await fireEvent(screen.getByTestId('switch-biometria'), 'valueChange', false);
    expect(avisos).toHaveBeenLastCalledWith({ kind: 'error', messageKey: 'bloqueo.errores.fallo' });
  });

  it('desactivarla avisa de que ya no se bloquea', async () => {
    const { contexts } = await renderWithProviders(<PrivacidadCard />, {
      bloqueo: { disponible: true, activada: true },
    });
    await fireEvent(screen.getByTestId('switch-biometria'), 'valueChange', false);
    expect(contexts.bloqueo.cambiarBiometria).toHaveBeenCalledWith(false);
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'seguridad.biometriaDesactivada',
    });
  });

  it('exporta mis datos a un JSON compartible', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 5, 12));
    vi.mocked(recopilarMisDatos).mockResolvedValue(datos());
    const { contexts } = await renderWithProviders(<PrivacidadCard />);
    await fireEvent.press(screen.getByTestId('btn-exportar-datos'));
    expect(recopilarMisDatos).toHaveBeenCalledWith('u-1');
    const [nombre, texto, tipo, titulo] = vi.mocked(compartirTexto).mock.calls[0] ?? [];
    expect(nombre).toBe('futbolgestor-mis-datos-2026-12-05.json');
    expect(JSON.parse(texto ?? '')).toMatchObject({ formato: 'futbolgestor.mis-datos.v1' });
    expect([tipo, titulo]).toEqual(['application/json', 'Mis datos de futbolgestor']);
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'exportacion.lista',
    });
    vi.useRealTimers();
  });

  it('si algún apartado no se pudo leer, lo avisa; si falla todo, muestra el error', async () => {
    vi.mocked(recopilarMisDatos).mockResolvedValueOnce(datos(['club-a/p1/salud', 'perfil']));
    const { contexts } = await renderWithProviders(<PrivacidadCard />);
    await fireEvent.press(screen.getByTestId('btn-exportar-datos'));
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'warning',
      messageKey: 'exportacion.parcial',
      params: { count: 2 },
    });

    vi.mocked(compartirTexto).mockRejectedValueOnce(
      new AppError('config', 'documentos.errores.noDisponible'),
    );
    vi.mocked(recopilarMisDatos).mockResolvedValueOnce(datos());
    await fireEvent.press(screen.getByTestId('btn-exportar-datos'));
    expect(screen.getByTestId('exportacion-error')).toBeOnTheScreen();
  });

  it('sin conexión no exporta: avisa de que necesita internet', async () => {
    await renderWithProviders(<PrivacidadCard />, { connectivity: { online: false } });
    await fireEvent.press(screen.getByTestId('btn-exportar-datos'));
    expect(recopilarMisDatos).not.toHaveBeenCalled();
    expect(screen.getByTestId('exportacion-error')).toHaveTextContent(/conexión/);
  });

  it('abre la política de privacidad y los términos, y vuelve a enseñar la introducción', async () => {
    const { contexts } = await renderWithProviders(<PrivacidadCard />);
    await fireEvent.press(screen.getByTestId('btn-legal-privacidad'));
    await fireEvent.press(screen.getByTestId('btn-legal-terminos'));
    expect(mockNavigation.navigate.mock.calls).toEqual([
      ['Legal', { tipo: 'privacidad' }],
      ['Legal', { tipo: 'terminos' }],
    ]);
    await fireEvent.press(screen.getByTestId('btn-repetir-introduccion'));
    expect(contexts.introduccion.repetir).toHaveBeenCalled();
  });
});

describe('Política de privacidad y términos (§14)', () => {
  it.each(['privacidad', 'terminos'] as const)(
    '%s: cuatro apartados y el aviso de texto provisional',
    async (tipo) => {
      await renderWithProviders(
        <LegalScreen
          navigation={mockNavigation as never}
          route={{ key: 'legal', name: 'Legal', params: { tipo } }}
        />,
      );
      expect(screen.getByTestId(`screen-legal-${tipo}`)).toBeOnTheScreen();
      for (const n of [1, 2, 3, 4]) {
        expect(screen.getByTestId(`legal-${tipo}-${n}`)).toBeOnTheScreen();
      }
      expect(screen.getByText(/Texto provisional/)).toBeOnTheScreen();
    },
  );
});
