import type { TranslationKey } from '../../i18n/types';

/**
 * Validaciones de cuenta y perfil (§8.1). Funciones puras: devuelven claves i18n para la
 * validación inline de los formularios.
 */

/** Normaliza el email antes de llamar a Firebase (§8.1): sin espacios y en minúsculas. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(normalizeEmail(email));
}

export const PASSWORD_MIN_LENGTH = 10;

export type PasswordRule = 'minLength' | 'uppercase' | 'digit';

/** Reglas de contraseña incumplidas: mínimo 10 caracteres, una mayúscula y un número. */
export function passwordIssues(password: string): PasswordRule[] {
  const issues: PasswordRule[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) issues.push('minLength');
  if (!/\p{Lu}/u.test(password)) issues.push('uppercase');
  if (!/\d/.test(password)) issues.push('digit');
  return issues;
}

export type FieldErrors<F extends string> = Partial<Record<F, TranslationKey>>;

export function hasErrors<F extends string>(errors: FieldErrors<F>): boolean {
  return Object.values(errors).some(Boolean);
}

export interface RegisterInput {
  email: string;
  emailRepeat: string;
  password: string;
  passwordRepeat: string;
}

export type RegisterField = keyof RegisterInput;

export function validateRegister(input: RegisterInput): FieldErrors<RegisterField> {
  const errors: FieldErrors<RegisterField> = {};
  if (!input.email.trim()) errors.email = 'validation.required';
  else if (!isValidEmail(input.email)) errors.email = 'validation.emailInvalid';

  if (!input.emailRepeat.trim()) errors.emailRepeat = 'validation.required';
  else if (normalizeEmail(input.emailRepeat) !== normalizeEmail(input.email)) {
    errors.emailRepeat = 'validation.emailMismatch';
  }

  if (!input.password) errors.password = 'validation.required';
  else if (passwordIssues(input.password).length > 0) errors.password = 'validation.passwordWeak';

  if (!input.passwordRepeat) errors.passwordRepeat = 'validation.required';
  else if (input.passwordRepeat !== input.password) {
    errors.passwordRepeat = 'validation.passwordMismatch';
  }
  return errors;
}

export interface LoginInput {
  email: string;
  password: string;
}

export function validateLogin(input: LoginInput): FieldErrors<keyof LoginInput> {
  const errors: FieldErrors<keyof LoginInput> = {};
  if (!input.email.trim()) errors.email = 'validation.required';
  else if (!isValidEmail(input.email)) errors.email = 'validation.emailInvalid';
  if (!input.password) errors.password = 'validation.required';
  return errors;
}

export function validateEmailOnly(email: string): FieldErrors<'email'> {
  if (!email.trim()) return { email: 'validation.required' };
  return isValidEmail(email) ? {} : { email: 'validation.emailInvalid' };
}

export interface ChangePasswordInput {
  current: string;
  next: string;
  nextRepeat: string;
}

export function validateChangePassword(
  input: ChangePasswordInput,
): FieldErrors<keyof ChangePasswordInput> {
  const errors: FieldErrors<keyof ChangePasswordInput> = {};
  if (!input.current) errors.current = 'validation.required';
  if (!input.next) errors.next = 'validation.required';
  else if (passwordIssues(input.next).length > 0) errors.next = 'validation.passwordWeak';
  else if (input.next === input.current) errors.next = 'validation.passwordSameAsCurrent';
  if (!input.nextRepeat) errors.nextRepeat = 'validation.required';
  else if (input.nextRepeat !== input.next) errors.nextRepeat = 'validation.passwordMismatch';
  return errors;
}

export interface PersonalDataInput {
  nombre: string;
  apellidos: string;
  telefono?: string;
}

const PHONE_RE = /^\+?[\d\s-]{6,20}$/;

export function validatePersonalData(
  input: PersonalDataInput,
): FieldErrors<keyof PersonalDataInput> {
  const errors: FieldErrors<keyof PersonalDataInput> = {};
  const nombre = input.nombre.trim();
  const apellidos = input.apellidos.trim();
  if (!nombre) errors.nombre = 'validation.required';
  else if (nombre.length > 100) errors.nombre = 'validation.tooLong';
  if (!apellidos) errors.apellidos = 'validation.required';
  else if (apellidos.length > 150) errors.apellidos = 'validation.tooLong';
  const telefono = input.telefono?.trim();
  if (telefono && !PHONE_RE.test(telefono)) errors.telefono = 'validation.phoneInvalid';
  return errors;
}

export interface CreateClubInput extends PersonalDataInput {
  clubNombre: string;
  clubNombreCorto: string;
}

export function validateCreateClub(input: CreateClubInput): FieldErrors<keyof CreateClubInput> {
  const errors: FieldErrors<keyof CreateClubInput> = { ...validatePersonalData(input) };
  const nombre = input.clubNombre.trim();
  const corto = input.clubNombreCorto.trim();
  if (!nombre) errors.clubNombre = 'validation.required';
  else if (nombre.length > 100) errors.clubNombre = 'validation.tooLong';
  if (!corto) errors.clubNombreCorto = 'validation.required';
  else if (corto.length > 30) errors.clubNombreCorto = 'validation.tooLong';
  return errors;
}

/** Normaliza el código de invitación tecleado (sin espacios, en mayúsculas). */
export function normalizeInvitationCode(code: string): string {
  return code.replace(/\s+/g, '').toUpperCase();
}

/**
 * Comprueba la frase de confirmación para eliminar la cuenta (§8.1). Ignora espacios en los
 * extremos y mayúsculas/minúsculas, pero exige la frase completa.
 */
export function isDeletePhraseValid(typed: string, expected: string): boolean {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleUpperCase();
  return norm(typed).length > 0 && norm(typed) === norm(expected);
}
