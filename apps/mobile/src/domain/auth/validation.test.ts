import { describe, expect, it } from 'vitest';

import {
  hasErrors,
  isDeletePhraseValid,
  isValidEmail,
  normalizeEmail,
  normalizeInvitationCode,
  passwordIssues,
  validateChangePassword,
  validateCreateClub,
  validateEmailOnly,
  validateLogin,
  validatePersonalData,
  validateRegister,
} from './validation';

describe('email', () => {
  it('se normaliza con trim y minúsculas antes de llamar a Firebase (§8.1)', () => {
    expect(normalizeEmail('  Ana.Garcia@Club.ES ')).toBe('ana.garcia@club.es');
  });

  it.each([
    ['ana@club.es', true],
    [' ANA@CLUB.ES ', true],
    ['ana@club', false],
    ['ana club@es.es', false],
    ['@club.es', false],
    ['', false],
  ])('%s → %s', (email, ok) => {
    expect(isValidEmail(email)).toBe(ok);
  });
});

describe('contraseña (≥ 10, mayúscula y número)', () => {
  it.each([
    ['Abcdefghi1', []],
    ['Ábcdefghi1', []],
    ['abcdefghi1', ['uppercase']],
    ['Abcdefghij', ['digit']],
    ['Abc1', ['minLength']],
    ['', ['minLength', 'uppercase', 'digit']],
  ])('%s → %j', (password, issues) => {
    expect(passwordIssues(password)).toEqual(issues);
  });
});

describe('validateRegister', () => {
  const ok = {
    email: 'ana@club.es',
    emailRepeat: 'ANA@club.es ',
    password: 'Abcdefghi1',
    passwordRepeat: 'Abcdefghi1',
  };

  it('sin errores cuando todo es válido (el email repetido se compara normalizado)', () => {
    expect(hasErrors(validateRegister(ok))).toBe(false);
  });

  it('marca cada campo con su error', () => {
    expect(
      validateRegister({ email: '', emailRepeat: '', password: '', passwordRepeat: '' }),
    ).toEqual({
      email: 'validation.required',
      emailRepeat: 'validation.required',
      password: 'validation.required',
      passwordRepeat: 'validation.required',
    });
    expect(validateRegister({ ...ok, email: 'mal', emailRepeat: 'otro@club.es' })).toMatchObject({
      email: 'validation.emailInvalid',
      emailRepeat: 'validation.emailMismatch',
    });
    expect(validateRegister({ ...ok, password: 'debil', passwordRepeat: 'otra' })).toMatchObject({
      password: 'validation.passwordWeak',
      passwordRepeat: 'validation.passwordMismatch',
    });
  });
});

describe('login, email suelto y cambio de contraseña', () => {
  it('login exige email válido y contraseña', () => {
    expect(validateLogin({ email: 'x', password: '' })).toEqual({
      email: 'validation.emailInvalid',
      password: 'validation.required',
    });
    expect(hasErrors(validateLogin({ email: 'ana@club.es', password: 'x' }))).toBe(false);
  });

  it('recuperar contraseña valida solo el email', () => {
    expect(validateEmailOnly('')).toEqual({ email: 'validation.required' });
    expect(validateEmailOnly('ana@')).toEqual({ email: 'validation.emailInvalid' });
    expect(validateEmailOnly('ana@club.es')).toEqual({});
  });

  it('la nueva contraseña debe ser robusta, distinta y repetida', () => {
    expect(validateChangePassword({ current: '', next: '', nextRepeat: '' })).toEqual({
      current: 'validation.required',
      next: 'validation.required',
      nextRepeat: 'validation.required',
    });
    expect(
      validateChangePassword({
        current: 'Abcdefghi1',
        next: 'Abcdefghi1',
        nextRepeat: 'Abcdefghi1',
      }).next,
    ).toBe('validation.passwordSameAsCurrent');
    expect(
      validateChangePassword({ current: 'x', next: 'Nuevaclave9', nextRepeat: 'Otra' }).nextRepeat,
    ).toBe('validation.passwordMismatch');
    expect(
      hasErrors(
        validateChangePassword({ current: 'x', next: 'Nuevaclave9', nextRepeat: 'Nuevaclave9' }),
      ),
    ).toBe(false);
  });
});

describe('datos personales y alta de club', () => {
  it('nombre y apellidos obligatorios; teléfono opcional pero válido', () => {
    expect(validatePersonalData({ nombre: ' ', apellidos: '' })).toEqual({
      nombre: 'validation.required',
      apellidos: 'validation.required',
    });
    expect(validatePersonalData({ nombre: 'Ana', apellidos: 'García', telefono: 'abc' })).toEqual({
      telefono: 'validation.phoneInvalid',
    });
    expect(
      validatePersonalData({ nombre: 'Ana', apellidos: 'García', telefono: '+34 600 000 000' }),
    ).toEqual({});
    expect(validatePersonalData({ nombre: 'A'.repeat(101), apellidos: 'B'.repeat(151) })).toEqual({
      nombre: 'validation.tooLong',
      apellidos: 'validation.tooLong',
    });
  });

  it('el club necesita nombre (≤ 100) y nombre corto (≤ 30)', () => {
    const base = {
      nombre: 'Ana',
      apellidos: 'García',
      clubNombre: 'CD Demo',
      clubNombreCorto: 'Demo',
    };
    expect(validateCreateClub(base)).toEqual({});
    expect(
      validateCreateClub({ ...base, clubNombre: '', clubNombreCorto: 'x'.repeat(31) }),
    ).toEqual({
      clubNombre: 'validation.required',
      clubNombreCorto: 'validation.tooLong',
    });
    expect(
      validateCreateClub({ ...base, clubNombre: 'x'.repeat(101), clubNombreCorto: '' }),
    ).toEqual({
      clubNombre: 'validation.tooLong',
      clubNombreCorto: 'validation.required',
    });
  });
});

describe('código de invitación y frase de borrado', () => {
  it('el código se normaliza sin espacios y en mayúsculas', () => {
    expect(normalizeInvitationCode(' abcd 1234 ')).toBe('ABCD1234');
  });

  it('la frase de confirmación debe coincidir completa (§8.1)', () => {
    expect(isDeletePhraseValid('eliminar mi cuenta', 'ELIMINAR MI CUENTA')).toBe(true);
    expect(isDeletePhraseValid('  ELIMINAR   MI CUENTA ', 'ELIMINAR MI CUENTA')).toBe(true);
    expect(isDeletePhraseValid('ELIMINAR', 'ELIMINAR MI CUENTA')).toBe(false);
    expect(isDeletePhraseValid('', '')).toBe(false);
  });
});
