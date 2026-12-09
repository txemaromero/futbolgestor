import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import type { TranslationKey } from '../i18n/types';
import { resendVerificationEmail } from '../services/auth.service';
import { useSubmit } from '../shared/hooks/useSubmit';

export const RESEND_COOLDOWN_SECONDS = 60;

export interface VerifyEmailViewModel {
  state: {
    email: string;
    cooldown: number;
    resent: boolean;
    notYetVerified: boolean;
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: {
    resend: () => Promise<void>;
    check: () => Promise<void>;
    signOut: () => Promise<void>;
  };
}

/** Verificación de email (§8.1): reenviar (con espera) y «ya lo he verificado». */
export function useVerifyEmailViewModel(): VerifyEmailViewModel {
  const { user, refreshUser, signOut } = useAuth();
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);
  const [notYetVerified, setNotYetVerified] = useState(false);
  const { submitting, error, run } = useSubmit();

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const resend = useCallback(async () => {
    if (cooldown > 0) return;
    const result = await run(resendVerificationEmail);
    if (result.ok) {
      setResent(true);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    }
  }, [cooldown, run]);

  const check = useCallback(async () => {
    setNotYetVerified(false);
    const result = await run(refreshUser);
    if (result.ok && !result.value?.emailVerified) setNotYetVerified(true);
  }, [refreshUser, run]);

  return {
    state: {
      email: user?.email ?? '',
      cooldown,
      resent,
      notYetVerified,
      formError: error,
      submitting,
    },
    actions: { resend, check, signOut },
  };
}
