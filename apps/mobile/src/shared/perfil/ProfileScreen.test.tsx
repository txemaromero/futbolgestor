import { fireEvent, screen } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import { imagePicker } from '../../../test/mocks/libraries';
import { makeProfile, renderWithProviders } from '../../../test/utils/renderWithProviders';
import { AppError } from '../../domain/errors';
import * as accountService from '../../services/account.service';
import * as authService from '../../services/auth.service';
import * as storageService from '../../services/storage.service';
import * as userService from '../../services/user.service';
import { ProfileScreen } from './ProfileScreen';

vi.mock('../../services/user.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/user.service')>()),
  updateUserProfile: vi.fn(async () => undefined),
}));
vi.mock('../../services/storage.service', () => ({
  uploadUserAvatar: vi.fn(async () => 'https://foto/nueva.jpg'),
}));
vi.mock('../../services/auth.service', () => ({ changePassword: vi.fn(async () => undefined) }));
vi.mock('../../services/account.service', () => ({
  getClubCoordination: vi.fn(async () => [
    { clubId: 'club-a', clubNombre: 'Club A', esCoordinador: false, coordinadoresActivos: 0 },
  ]),
  deleteAccount: vi.fn(async () => undefined),
}));

describe('ProfileScreen (§8.1)', () => {
  it('muestra los datos del perfil y guarda los cambios', async () => {
    const { contexts } = await renderWithProviders(<ProfileScreen />);
    expect(screen.getByTestId('text-email')).toHaveTextContent('ana@test.local');
    expect(screen.getByTestId('input-nombre').props.value).toBe('Ana');
    await fireEvent.changeText(screen.getByTestId('input-telefono'), '600111222');
    await fireEvent.press(screen.getByTestId('btn-save-profile'));
    expect(userService.updateUserProfile).toHaveBeenCalledWith('u-1', {
      nombre: 'Ana',
      apellidos: 'García',
      telefono: '600111222',
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'profile.saved',
    });
  });

  it('no guarda con datos inválidos', async () => {
    await renderWithProviders(<ProfileScreen />);
    await fireEvent.changeText(screen.getByTestId('input-nombre'), '');
    await fireEvent.press(screen.getByTestId('btn-save-profile'));
    expect(screen.getByTestId('input-nombre-error')).toBeOnTheScreen();
    expect(userService.updateUserProfile).not.toHaveBeenCalled();
  });

  it('idioma, tema y notificaciones se guardan al momento', async () => {
    await renderWithProviders(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('list-language-en'));
    await fireEvent.press(screen.getByTestId('list-theme-dark'));
    await fireEvent(screen.getByTestId('input-notif-salud'), 'valueChange', false);
    expect(vi.mocked(userService.updateUserProfile).mock.calls.map(([, patch]) => patch)).toEqual([
      { idioma: 'en' },
      { tema: 'dark' },
      {
        preferencias_notificacion: {
          convocatorias: true,
          cambios_evento: true,
          respuestas: true,
          salud: false,
          recordatorios: true,
          partidos: true,
        },
      },
    ]);
  });

  it('cambia la foto desde la galería (recorte cuadrado y compresión)', async () => {
    const { contexts } = await renderWithProviders(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('btn-photo-gallery'));
    expect(storageService.uploadUserAvatar).toHaveBeenCalledWith('u-1', 'file:///comprimida.jpg');
    expect(userService.updateUserProfile).toHaveBeenCalledWith('u-1', {
      foto_url: 'https://foto/nueva.jpg',
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'profile.photoUpdated',
    });
  });

  it('sin permiso de cámara explica cómo activarlo', async () => {
    imagePicker.requestCameraPermissionsAsync.mockResolvedValueOnce({ granted: false });
    const { contexts } = await renderWithProviders(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('btn-photo-camera'));
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'warning',
      messageKey: 'profile.permissionDenied',
      params: { source: 'cámara' },
    });
    expect(storageService.uploadUserAvatar).not.toHaveBeenCalled();
  });

  it('cambiar contraseña: valida, reautentica y confirma', async () => {
    const { contexts } = await renderWithProviders(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('btn-change-password'));
    expect(screen.getByTestId('modal-change-password')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('input-current-password'), 'Actual12345');
    await fireEvent.changeText(screen.getByTestId('input-new-password'), 'Nueva123456');
    await fireEvent.changeText(screen.getByTestId('input-new-password-repeat'), 'Nueva123456');
    await fireEvent.press(screen.getByTestId('modal-change-password-confirm'));
    expect(authService.changePassword).toHaveBeenCalledWith('Actual12345', 'Nueva123456');
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'profile.passwordChanged',
    });
  });

  it('cambiar contraseña: la actual incorrecta se explica en el diálogo', async () => {
    vi.mocked(authService.changePassword).mockRejectedValueOnce(
      new AppError('auth', 'auth.errors.wrongPassword'),
    );
    await renderWithProviders(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('btn-change-password'));
    await fireEvent.changeText(screen.getByTestId('input-current-password'), 'Mal');
    await fireEvent.changeText(screen.getByTestId('input-new-password'), 'Nueva123456');
    await fireEvent.changeText(screen.getByTestId('input-new-password-repeat'), 'Nueva123456');
    await fireEvent.press(screen.getByTestId('modal-change-password-confirm'));
    expect(screen.getByText('La contraseña actual no es correcta.')).toBeOnTheScreen();
  });

  it('eliminar cuenta exige la frase exacta y la contraseña', async () => {
    await renderWithProviders(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('btn-delete-account'));
    expect(screen.getByTestId('modal-delete-account-confirm')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('input-delete-phrase'), 'ELIMINAR');
    await fireEvent.changeText(screen.getByTestId('input-delete-password'), 'Clave12345');
    expect(screen.getByTestId('modal-delete-account-confirm')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('input-delete-phrase'), 'eliminar mi cuenta');
    expect(screen.getByTestId('modal-delete-account-confirm')).toBeEnabled();
    await fireEvent.press(screen.getByTestId('modal-delete-account-confirm'));
    expect(accountService.deleteAccount).toHaveBeenCalledWith({
      uid: 'u-1',
      password: 'Clave12345',
      clubIds: ['club-a'],
    });
  });

  it('eliminar cuenta se bloquea si es el único coordinador', async () => {
    vi.mocked(accountService.getClubCoordination).mockResolvedValueOnce([
      { clubId: 'club-a', clubNombre: 'Club A', esCoordinador: true, coordinadoresActivos: 1 },
    ]);
    await renderWithProviders(<ProfileScreen />, { auth: { profile: makeProfile() } });
    await fireEvent.press(screen.getByTestId('btn-delete-account'));
    expect(screen.getByTestId('delete-blocked')).toHaveTextContent(
      'Eres el único coordinador de Club A.',
      { exact: false },
    );
    expect(screen.queryByTestId('input-delete-phrase')).toBeNull();
    expect(screen.getByTestId('modal-delete-account-confirm')).toBeDisabled();
  });

  it('cierra sesión', async () => {
    const { contexts } = await renderWithProviders(<ProfileScreen />);
    await fireEvent.press(screen.getByTestId('btn-sign-out'));
    expect(contexts.auth.signOut).toHaveBeenCalled();
  });
});
