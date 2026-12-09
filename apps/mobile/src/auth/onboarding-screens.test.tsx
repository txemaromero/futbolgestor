import { fireEvent, screen } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import { mockNavigation } from '../../test/mocks/libraries';
import {
  makeMiembro,
  makeProfile,
  renderWithProviders,
} from '../../test/utils/renderWithProviders';
import { AppError } from '../domain/errors';
import * as clubService from '../services/club.service';
import * as userService from '../services/user.service';
import { ClubOnboardingScreen } from './ClubOnboardingScreen';
import { CreateClubScreen } from './CreateClubScreen';
import { JoinClubScreen } from './JoinClubScreen';
import { LockedProfileScreen } from './LockedProfileScreen';
import { ProfileCompletionScreen } from './ProfileCompletionScreen';

vi.mock('../services/club.service', () => ({
  createClub: vi.fn(async () => 'club-nuevo'),
  findClubByInvitationCode: vi.fn(async (code: string) =>
    code === 'ABCD1234' ? { clubId: 'club-a', clubNombre: 'Club A' } : null,
  ),
  requestToJoinClub: vi.fn(async () => undefined),
  leaveJoinRequest: vi.fn(async () => undefined),
}));
vi.mock('../services/user.service', () => ({ updateUserProfile: vi.fn(async () => undefined) }));

const sinClub = {
  auth: {
    profile: makeProfile({ club_activo_uid: undefined, club_ids: [], nombre: '', apellidos: '' }),
  },
};

describe('ClubOnboardingScreen', () => {
  it('ofrece unirse con código o crear un club', async () => {
    await renderWithProviders(<ClubOnboardingScreen />, sinClub);
    await fireEvent.press(screen.getByTestId('btn-join-club'));
    await fireEvent.press(screen.getByTestId('btn-create-club'));
    expect(mockNavigation.navigate.mock.calls).toEqual([['JoinClub'], ['CreateClub']]);
  });
});

describe('CreateClubScreen (§7.1)', () => {
  it('valida los campos obligatorios', async () => {
    await renderWithProviders(<CreateClubScreen />, sinClub);
    await fireEvent.press(screen.getByTestId('btn-submit-create-club'));
    expect(screen.getByTestId('input-club-nombre-error')).toHaveTextContent(
      'Este campo es obligatorio.',
    );
    expect(screen.getByTestId('input-nombre-error')).toBeOnTheScreen();
    expect(clubService.createClub).not.toHaveBeenCalled();
  });

  it('crea el club con el usuario como coordinador y lo celebra', async () => {
    const { contexts } = await renderWithProviders(<CreateClubScreen />, sinClub);
    await fireEvent.changeText(screen.getByTestId('input-club-nombre'), 'CD Demo');
    await fireEvent.changeText(screen.getByTestId('input-club-nombre-corto'), 'Demo');
    await fireEvent.changeText(screen.getByTestId('input-nombre'), 'Ana');
    await fireEvent.changeText(screen.getByTestId('input-apellidos'), 'García');
    await fireEvent.press(screen.getByTestId('btn-submit-create-club'));
    expect(clubService.createClub).toHaveBeenCalledWith({
      clubNombre: 'CD Demo',
      clubNombreCorto: 'Demo',
      nombre: 'Ana',
      apellidos: 'García',
      uid: 'u-1',
      email: 'ana@test.local',
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'onboarding.createClub.success',
    });
  });

  it('un fallo se muestra en el formulario', async () => {
    vi.mocked(clubService.createClub).mockRejectedValueOnce(
      new AppError('network', 'errors.network'),
    );
    await renderWithProviders(<CreateClubScreen />, sinClub);
    await fireEvent.changeText(screen.getByTestId('input-club-nombre'), 'CD Demo');
    await fireEvent.changeText(screen.getByTestId('input-club-nombre-corto'), 'Demo');
    await fireEvent.changeText(screen.getByTestId('input-nombre'), 'Ana');
    await fireEvent.changeText(screen.getByTestId('input-apellidos'), 'García');
    await fireEvent.press(screen.getByTestId('btn-submit-create-club'));
    expect(screen.getByTestId('create-club-error')).toHaveTextContent('No hay conexión.', {
      exact: false,
    });
  });
});

describe('JoinClubScreen (§7.1)', () => {
  it('valida el formato del código', async () => {
    await renderWithProviders(<JoinClubScreen />, sinClub);
    await fireEvent.changeText(screen.getByTestId('input-invitation-code'), 'abc');
    await fireEvent.press(screen.getByTestId('btn-lookup-club'));
    expect(screen.getByTestId('input-invitation-code-error')).toHaveTextContent(
      'El código tiene 8 letras o números.',
    );
    expect(clubService.findClubByInvitationCode).not.toHaveBeenCalled();
  });

  it('código inexistente', async () => {
    await renderWithProviders(<JoinClubScreen />, sinClub);
    await fireEvent.changeText(screen.getByTestId('input-invitation-code'), 'zzzz 9999');
    await fireEvent.press(screen.getByTestId('btn-lookup-club'));
    expect(clubService.findClubByInvitationCode).toHaveBeenCalledWith('ZZZZ9999');
    expect(screen.getByTestId('input-invitation-code-error')).toHaveTextContent(
      'No hay ningún club con ese código.',
    );
  });

  it('encuentra el club y envía la solicitud', async () => {
    const { contexts } = await renderWithProviders(<JoinClubScreen />, sinClub);
    await fireEvent.changeText(screen.getByTestId('input-invitation-code'), 'abcd1234');
    await fireEvent.press(screen.getByTestId('btn-lookup-club'));
    expect(screen.getByText('Club encontrado: Club A')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('input-nombre'), 'Ana');
    await fireEvent.changeText(screen.getByTestId('input-apellidos'), 'García');
    await fireEvent.press(screen.getByTestId('btn-send-join-request'));
    expect(clubService.requestToJoinClub).toHaveBeenCalledWith({
      clubId: 'club-a',
      uid: 'u-1',
      email: 'ana@test.local',
      nombre: 'Ana',
      apellidos: 'García',
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'onboarding.joinClub.sent',
    });
  });
});

describe('LockedProfileScreen', () => {
  it('pendiente: explica la espera y permite cancelar la solicitud', async () => {
    await renderWithProviders(<LockedProfileScreen kind="pendiente" />, {
      club: { miembro: null, club: null },
    });
    expect(screen.getByText('Solicitud pendiente')).toBeOnTheScreen();
    expect(screen.getByText(/tu club está pendiente de aprobación/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('btn-cancel-request'));
    expect(clubService.leaveJoinRequest).toHaveBeenCalledWith('club-a', 'u-1', true);
  });

  it('rechazada: permite probar con otro código', async () => {
    await renderWithProviders(<LockedProfileScreen kind="rechazada" />, {
      club: { miembro: null },
    });
    expect(screen.getByText('Solicitud rechazada')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('btn-try-another-code'));
    expect(clubService.leaveJoinRequest).toHaveBeenCalledWith('club-a', 'u-1', false);
  });

  it('bloqueado: no ofrece cancelar; sí comprobar y cerrar sesión', async () => {
    const { contexts } = await renderWithProviders(<LockedProfileScreen kind="bloqueado" />, {
      club: { miembro: makeMiembro({ estado: 'bloqueado' }) },
    });
    expect(screen.getByText('Perfil bloqueado')).toBeOnTheScreen();
    expect(screen.queryByTestId('btn-cancel-request')).toBeNull();
    await fireEvent.press(screen.getByTestId('btn-refresh-status'));
    await fireEvent.press(screen.getByTestId('btn-sign-out'));
    expect(contexts.auth.refreshUser).toHaveBeenCalled();
    expect(contexts.auth.signOut).toHaveBeenCalled();
  });
});

describe('ProfileCompletionScreen', () => {
  it('exige aceptar la política de privacidad y los términos', async () => {
    await renderWithProviders(<ProfileCompletionScreen />, {
      auth: { profile: makeProfile({ perfil_completo: false }) },
    });
    await fireEvent.press(screen.getByTestId('btn-complete-profile'));
    expect(screen.getByText('Debes aceptar para continuar.')).toBeOnTheScreen();
    expect(userService.updateUserProfile).not.toHaveBeenCalled();
  });

  it('guarda los datos y marca el perfil como completo', async () => {
    await renderWithProviders(<ProfileCompletionScreen />, {
      auth: { profile: makeProfile({ perfil_completo: false }) },
    });
    await fireEvent.changeText(screen.getByTestId('input-telefono'), '+34 600 111 222');
    await fireEvent.press(screen.getByTestId('input-accept-terms'));
    await fireEvent.press(screen.getByTestId('btn-complete-profile'));
    expect(userService.updateUserProfile).toHaveBeenCalledWith('u-1', {
      nombre: 'Ana',
      apellidos: 'García',
      telefono: '+34 600 111 222',
      perfil_completo: true,
    });
  });

  it('permite leer la política de privacidad y los términos antes de aceptar (§14)', async () => {
    await renderWithProviders(<ProfileCompletionScreen />, {
      auth: { profile: makeProfile({ perfil_completo: false }) },
    });
    await fireEvent.press(screen.getByTestId('btn-legal-privacidad'));
    await fireEvent.press(screen.getByTestId('btn-legal-terminos'));
    expect(mockNavigation.navigate.mock.calls).toEqual([
      ['Legal', { tipo: 'privacidad' }],
      ['Legal', { tipo: 'terminos' }],
    ]);
  });
});
