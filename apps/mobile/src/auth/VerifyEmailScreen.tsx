import { useI18n } from '../i18n';
import { AppText, Button, EmptyState, InlineNotification, Screen } from '../ui/components';
import { useVerifyEmailViewModel } from './useVerifyEmailViewModel';

export function VerifyEmailScreen() {
  const { t } = useI18n();
  const { state, actions } = useVerifyEmailViewModel();

  return (
    <Screen testID="screen-verify-email">
      <EmptyState
        icon="mail-unread-outline"
        title={t('auth.verify.title')}
        body={t('auth.verify.body', { email: state.email })}
      />
      {state.resent ? (
        <InlineNotification kind="success" message={t('auth.verify.resent')} />
      ) : null}
      {state.notYetVerified ? (
        <InlineNotification
          kind="warning"
          message={t('auth.verify.notYet')}
          testID="verify-not-yet"
        />
      ) : null}
      {state.formError ? <InlineNotification kind="error" message={t(state.formError)} /> : null}
      <Button
        testID="btn-check-verified"
        label={t('auth.verify.check')}
        onPress={() => void actions.check()}
        loading={state.submitting}
        size="field"
      />
      <Button
        testID="btn-resend-verification"
        variant="secondary"
        label={t('auth.verify.resend')}
        onPress={() => void actions.resend()}
        disabled={state.cooldown > 0}
      />
      {state.cooldown > 0 ? (
        <AppText tone="muted" center>
          {t('auth.verify.resendWait', { seconds: state.cooldown })}
        </AppText>
      ) : null}
      <Button
        testID="btn-sign-out"
        variant="text"
        label={t('auth.verify.useAnother')}
        onPress={() => void actions.signOut()}
      />
    </Screen>
  );
}
