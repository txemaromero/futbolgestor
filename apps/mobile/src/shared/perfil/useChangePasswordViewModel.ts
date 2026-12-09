import { useCallback, useState } from 'react';

import { useNotifications } from '../../contexts/NotificationContext';
import {
  hasErrors,
  passwordIssues,
  validateChangePassword,
  type ChangePasswordInput,
  type FieldErrors,
  type PasswordRule,
} from '../../domain/auth/validation';
import type { TranslationKey } from '../../i18n/types';
import { changePassword } from '../../services/auth.service';
import { useSubmit } from '../hooks/useSubmit';

const EMPTY: ChangePasswordInput = { current: '', next: '', nextRepeat: '' };

export interface ChangePasswordViewModel {
  state: ChangePasswordInput & {
    visible: boolean;
    errors: FieldErrors<keyof ChangePasswordInput>;
    unmetRules: PasswordRule[];
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: {
    open: () => void;
    close: () => void;
    setField: (field: keyof ChangePasswordInput, value: string) => void;
    submit: () => Promise<void>;
  };
}

/** Cambio de contraseña con reautenticación (§8.1). */
export function useChangePasswordViewModel(): ChangePasswordViewModel {
  const { showProfileNotification } = useNotifications();
  const [visible, setVisible] = useState(false);
  const [form, setForm] = useState<ChangePasswordInput>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors<keyof ChangePasswordInput>>({});
  const { submitting, error, setError, run } = useSubmit();

  const close = useCallback(() => {
    setVisible(false);
    setForm(EMPTY);
    setErrors({});
    setError(null);
  }, [setError]);

  const submit = useCallback(async () => {
    const validation = validateChangePassword(form);
    setErrors(validation);
    if (hasErrors(validation)) return;
    const result = await run(() => changePassword(form.current, form.next));
    if (result.ok) {
      close();
      showProfileNotification({ kind: 'success', messageKey: 'profile.passwordChanged' });
    }
  }, [close, form, run, showProfileNotification]);

  return {
    state: {
      ...form,
      visible,
      errors,
      unmetRules: passwordIssues(form.next),
      formError: error,
      submitting,
    },
    actions: {
      open: () => setVisible(true),
      close,
      setField: (field, value) => {
        setForm((f) => ({ ...f, [field]: value }));
        setErrors((e) => ({ ...e, [field]: undefined }));
      },
      submit,
    },
  };
}
