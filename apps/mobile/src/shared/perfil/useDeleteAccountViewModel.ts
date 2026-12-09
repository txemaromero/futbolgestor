import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { clubsWhereSoleCoordinator } from '../../domain/auth/account';
import { isDeletePhraseValid } from '../../domain/auth/validation';
import { useI18n } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import { deleteAccount, getClubCoordination } from '../../services/account.service';
import { useSubmit } from '../hooks/useSubmit';

export interface DeleteAccountViewModel {
  state: {
    visible: boolean;
    checking: boolean;
    /** Clubes en los que es el único coordinador: si hay alguno, no se puede eliminar. */
    blockingClubs: string[];
    phrase: string;
    typedPhrase: string;
    password: string;
    canConfirm: boolean;
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: {
    open: () => Promise<void>;
    close: () => void;
    setTypedPhrase: (v: string) => void;
    setPassword: (v: string) => void;
    confirm: () => Promise<void>;
  };
}

/**
 * Eliminar cuenta (§8.1): frase exacta de confirmación (i18n) y contraseña. Bloqueado si el
 * usuario es el único coordinador de algún club.
 */
export function useDeleteAccountViewModel(): DeleteAccountViewModel {
  const { t } = useI18n();
  const { user, profile } = useAuth();
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [blockingClubs, setBlockingClubs] = useState<string[]>([]);
  const [typedPhrase, setTypedPhrase] = useState('');
  const [password, setPassword] = useState('');
  const { submitting, error, setError, run } = useSubmit();
  const phrase = t('profile.deletePhrase');
  const clubIds = useMemo(() => profile?.club_ids ?? [], [profile]);

  const open = useCallback(async () => {
    if (!user) return;
    setVisible(true);
    setChecking(true);
    try {
      const coordination = await getClubCoordination(user.uid, clubIds);
      setBlockingClubs(clubsWhereSoleCoordinator(coordination).map((c) => c.clubNombre));
    } catch {
      setBlockingClubs([]);
    } finally {
      setChecking(false);
    }
  }, [clubIds, user]);

  const close = useCallback(() => {
    setVisible(false);
    setTypedPhrase('');
    setPassword('');
    setError(null);
  }, [setError]);

  const canConfirm =
    !checking &&
    blockingClubs.length === 0 &&
    isDeletePhraseValid(typedPhrase, phrase) &&
    password.length > 0;

  const confirm = useCallback(async () => {
    if (!user || !canConfirm) return;
    // Al borrar la cuenta, onAuthStateChanged lleva a la pantalla de login.
    await run(() => deleteAccount({ uid: user.uid, password, clubIds }));
  }, [canConfirm, clubIds, password, run, user]);

  return {
    state: {
      visible,
      checking,
      blockingClubs,
      phrase,
      typedPhrase,
      password,
      canConfirm,
      formError: error,
      submitting,
    },
    actions: { open, close, setTypedPhrase, setPassword, confirm },
  };
}
