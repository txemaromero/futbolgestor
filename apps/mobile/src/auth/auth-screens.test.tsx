import { fireEvent, screen } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import { mockNavigation, netInfo } from '../../test/mocks/libraries';
import { renderWithProviders } from '../../test/utils/renderWithProviders';
import { AppError } from '../domain/errors';
import * as authService from '../services/auth.service';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';
import { LoginScreen } from './LoginScreen';
import { RegisterScreen } from './RegisterScreen';
import { VerifyEmailScreen } from './VerifyEmailScreen';

vi.mock('../services/auth.service', () => ({
  requestPasswordReset: vi.fn(async () => undefined),
  resendVerificationEmail: vi.fn(async () => undefined),
}));

const signedOut = { auth: { status: 'signed_out' as const, user: null, profile: undefined } };

describe('LoginScreen (HP-01)', () => {
  it('valida inline sin llamar a Firebase', async () => {
    const { contexts } = await renderWithProviders(<LoginScreen />, signedOut);
    await fireEvent.press(screen.getByTestId('btn-login'));
    expect(screen.getByTestId('input-email-error')).toHaveTextContent('Este campo es obligatorio.');
    expect(screen.getByTestId('input-password-error')).toHaveTextContent(
      'Este campo es obligatorio.',
    );
    expect(contexts.auth.signIn).not.toHaveBeenCalled();
  });

  it('entra con el email tal cual lo escribe el usuario (el servicio lo normaliza)', async () => {
    const { contexts } = await renderWithProviders(<LoginScreen />, signedOut);
    await fireEvent.changeText(screen.getByTestId('input-email'), '  Ana@Test.local ');
    await fireEvent.changeText(screen.getByTestId('input-password'), 'Secreta1234');
    await fireEvent.press(screen.getByTestId('btn-login'));
    expect(contexts.auth.signIn).toHaveBeenCalledWith('  Ana@Test.local ', 'Secreta1234');
  });

  it('CA: credenciales incorrectas → «Credenciales inválidas…»', async () => {
    const signIn = vi.fn(async () => {
      throw new AppError('auth', 'auth.errors.invalidCredential');
    });
    await renderWithProviders(<LoginScreen />, { auth: { ...signedOut.auth, signIn } });
    await fireEvent.changeText(screen.getByTestId('input-email'), 'ana@test.local');
    await fireEvent.changeText(screen.getByTestId('input-password'), 'Mala');
    await fireEvent.press(screen.getByTestId('btn-login'));
    expect(screen.getByTestId('login-error')).toHaveTextContent(
      'Credenciales inválidas. Verifica tu email y contraseña.',
    );
  });

  it('sin conexión en el primer login avisa y no intenta entrar', async () => {
    netInfo.default.fetch.mockResolvedValueOnce({ isConnected: false, isInternetReachable: false });
    const { contexts } = await renderWithProviders(<LoginScreen />, signedOut);
    await fireEvent.changeText(screen.getByTestId('input-email'), 'ana@test.local');
    await fireEvent.changeText(screen.getByTestId('input-password'), 'Secreta1234');
    await fireEvent.press(screen.getByTestId('btn-login'));
    expect(screen.getByTestId('login-error')).toHaveTextContent(
      'Necesitas conexión a internet para iniciar sesión por primera vez.',
    );
    expect(contexts.auth.signIn).not.toHaveBeenCalled();
  });

  it('muestra y oculta la contraseña', async () => {
    await renderWithProviders(<LoginScreen />, signedOut);
    const input = screen.getByTestId('input-password');
    expect(input.props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByLabelText('Mostrar contraseña'));
    expect(screen.getByTestId('input-password').props.secureTextEntry).toBe(false);
    expect(screen.getByLabelText('Ocultar contraseña')).toBeOnTheScreen();
  });

  it('navega a registro y a recuperar contraseña', async () => {
    await renderWithProviders(<LoginScreen />, signedOut);
    await fireEvent.press(screen.getByTestId('btn-go-register'));
    await fireEvent.press(screen.getByTestId('btn-forgot-password'));
    expect(mockNavigation.navigate.mock.calls).toEqual([['Register'], ['ForgotPassword']]);
  });
});

describe('RegisterScreen', () => {
  const fill = async (values: Record<string, string>) => {
    for (const [testID, value] of Object.entries(values)) {
      await fireEvent.changeText(screen.getByTestId(testID), value);
    }
  };

  it('validación inline: emails y contraseñas que no coinciden y contraseña débil', async () => {
    const { contexts } = await renderWithProviders(<RegisterScreen />, signedOut);
    await fill({
      'input-email': 'ana@test.local',
      'input-email-repeat': 'otra@test.local',
      'input-password': 'debil',
      'input-password-repeat': 'otra',
    });
    await fireEvent.press(screen.getByTestId('btn-register'));
    expect(screen.getByTestId('input-email-repeat-error')).toHaveTextContent(
      'Los emails no coinciden.',
    );
    expect(screen.getByTestId('input-password-error')).toHaveTextContent(
      'La contraseña no cumple los requisitos.',
    );
    expect(screen.getByTestId('input-password-repeat-error')).toHaveTextContent(
      'Las contraseñas no coinciden.',
    );
    expect(contexts.auth.signUp).not.toHaveBeenCalled();
  });

  it('muestra los requisitos de la contraseña y registra con datos válidos', async () => {
    const { contexts } = await renderWithProviders(<RegisterScreen />, signedOut);
    expect(screen.getByText('Al menos 10 caracteres')).toBeOnTheScreen();
    await fill({
      'input-email': 'ana@test.local',
      'input-email-repeat': 'ANA@test.local',
      'input-password': 'Segura12345',
      'input-password-repeat': 'Segura12345',
    });
    await fireEvent.press(screen.getByTestId('btn-register'));
    expect(contexts.auth.signUp).toHaveBeenCalledWith('ana@test.local', 'Segura12345');
  });

  it('un email ya registrado se explica', async () => {
    const signUp = vi.fn(async () => {
      throw new AppError('auth', 'auth.errors.emailInUse');
    });
    await renderWithProviders(<RegisterScreen />, { auth: { ...signedOut.auth, signUp } });
    await fill({
      'input-email': 'ana@test.local',
      'input-email-repeat': 'ana@test.local',
      'input-password': 'Segura12345',
      'input-password-repeat': 'Segura12345',
    });
    await fireEvent.press(screen.getByTestId('btn-register'));
    expect(screen.getByTestId('register-error')).toHaveTextContent(
      'Ya existe una cuenta con ese email.',
    );
  });
});

describe('ForgotPasswordScreen', () => {
  it('envía el enlace y muestra el mensaje neutro', async () => {
    await renderWithProviders(<ForgotPasswordScreen />, signedOut);
    await fireEvent.changeText(screen.getByTestId('input-email'), 'ana@test.local');
    await fireEvent.press(screen.getByTestId('btn-send-reset'));
    expect(authService.requestPasswordReset).toHaveBeenCalledWith('ana@test.local');
    expect(screen.getByTestId('forgot-sent')).toHaveTextContent(
      'Si existe una cuenta con ese email, recibirás un enlace para restablecer la contraseña.',
    );
  });

  it('exige un email válido', async () => {
    await renderWithProviders(<ForgotPasswordScreen />, signedOut);
    await fireEvent.changeText(screen.getByTestId('input-email'), 'ana@');
    await fireEvent.press(screen.getByTestId('btn-send-reset'));
    expect(screen.getByTestId('input-email-error')).toHaveTextContent('Introduce un email válido.');
    expect(authService.requestPasswordReset).not.toHaveBeenCalled();
  });
});

describe('VerifyEmailScreen', () => {
  const unverified = { user: { uid: 'u-1', email: 'ana@test.local', emailVerified: false } };

  it('muestra el email y reenvía con espera', async () => {
    await renderWithProviders(<VerifyEmailScreen />, { auth: unverified });
    expect(screen.getByText(/ana@test\.local/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('btn-resend-verification'));
    expect(authService.resendVerificationEmail).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Podrás reenviarlo en 60 s')).toBeOnTheScreen();
    expect(screen.getByTestId('btn-resend-verification')).toBeDisabled();
  });

  it('«Ya lo he verificado» recarga y avisa si aún no lo está', async () => {
    const refreshUser = vi.fn(async () => ({
      uid: 'u-1',
      email: 'ana@test.local',
      emailVerified: false,
    }));
    await renderWithProviders(<VerifyEmailScreen />, { auth: { ...unverified, refreshUser } });
    await fireEvent.press(screen.getByTestId('btn-check-verified'));
    expect(refreshUser).toHaveBeenCalled();
    expect(screen.getByTestId('verify-not-yet')).toBeOnTheScreen();
  });

  it('«Usar otra cuenta» cierra la sesión', async () => {
    const { contexts } = await renderWithProviders(<VerifyEmailScreen />, { auth: unverified });
    await fireEvent.press(screen.getByTestId('btn-sign-out'));
    expect(contexts.auth.signOut).toHaveBeenCalled();
  });
});
