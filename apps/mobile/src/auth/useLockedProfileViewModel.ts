import { useCallback } from 'react';

import { useAuth } from '../contexts/AuthContext';
import { useClub } from '../contexts/ClubContext';
import type { TranslationKey } from '../i18n/types';
import { leaveJoinRequest } from '../services/club.service';
import { useSubmit } from '../shared/hooks/useSubmit';

export type LockedKind = 'pendiente' | 'rechazada' | 'bloqueado';

export interface LockedProfileViewModel {
  state: {
    kind: LockedKind;
    clubName: string | null;
    formError: TranslationKey | null;
    submitting: boolean;
  };
  actions: {
    refresh: () => Promise<void>;
    cancelRequest: () => Promise<void>;
    tryAnotherCode: () => Promise<void>;
    signOut: () => Promise<void>;
  };
}

/**
 * Perfil pendiente, rechazado o bloqueado (§7.1, `LockedProfile`). El estado cambia solo en
 * cuanto el coordinador decide: las suscripciones del ClubContext están vivas.
 */
export function useLockedProfileViewModel(kind: LockedKind): LockedProfileViewModel {
  const { user, signOut, refreshUser } = useAuth();
  const { clubId, club } = useClub();
  const { submitting, error, run } = useSubmit();

  const leave = useCallback(
    async (pendiente: boolean) => {
      if (!user || !clubId) return;
      await run(() => leaveJoinRequest(clubId, user.uid, pendiente));
    },
    [clubId, run, user],
  );

  return {
    state: { kind, clubName: club?.nombre ?? null, formError: error, submitting },
    actions: {
      refresh: async () => {
        await run(refreshUser);
      },
      cancelRequest: () => leave(true),
      tryAnotherCode: () => leave(false),
      signOut,
    },
  };
}
