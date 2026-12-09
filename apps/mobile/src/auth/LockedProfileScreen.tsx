import { useI18n } from '../i18n';
import type { TranslationKey } from '../i18n/types';
import { Button, EmptyState, InlineNotification, Screen, type IconName } from '../ui/components';
import { useLockedProfileViewModel, type LockedKind } from './useLockedProfileViewModel';

const CONTENT: Record<LockedKind, { icon: IconName; title: TranslationKey; body: TranslationKey }> =
  {
    pendiente: { icon: 'time-outline', title: 'locked.pendingTitle', body: 'locked.pendingBody' },
    rechazada: {
      icon: 'close-circle-outline',
      title: 'locked.rejectedTitle',
      body: 'locked.rejectedBody',
    },
    bloqueado: {
      icon: 'lock-closed-outline',
      title: 'locked.blockedTitle',
      body: 'locked.blockedBody',
    },
  };

export function LockedProfileScreen({ kind }: { kind: LockedKind }) {
  const { t } = useI18n();
  const { state, actions } = useLockedProfileViewModel(kind);
  const content = CONTENT[kind];
  const club = state.clubName ?? t('locked.yourClub');

  return (
    <Screen testID={`screen-locked-${kind}`}>
      <EmptyState icon={content.icon} title={t(content.title)} body={t(content.body, { club })} />
      {state.formError ? <InlineNotification kind="error" message={t(state.formError)} /> : null}
      <Button
        testID="btn-refresh-status"
        label={t('locked.refresh')}
        onPress={() => void actions.refresh()}
        loading={state.submitting}
      />
      {kind === 'pendiente' ? (
        <Button
          testID="btn-cancel-request"
          variant="secondary"
          label={t('locked.cancelRequest')}
          onPress={() => void actions.cancelRequest()}
          disabled={state.submitting}
        />
      ) : null}
      {kind === 'rechazada' ? (
        <Button
          testID="btn-try-another-code"
          variant="secondary"
          label={t('locked.tryAnother')}
          onPress={() => void actions.tryAnotherCode()}
          disabled={state.submitting}
        />
      ) : null}
      <Button
        testID="btn-sign-out"
        variant="text"
        label={t('common.signOut')}
        onPress={() => void actions.signOut()}
      />
    </Screen>
  );
}
