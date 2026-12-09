import { useI18n } from '../i18n';
import { AppText, Button, InlineNotification, Screen, TextField } from '../ui/components';
import { useForgotPasswordViewModel } from './useForgotPasswordViewModel';

export function ForgotPasswordScreen() {
  const { t } = useI18n();
  const { state, actions } = useForgotPasswordViewModel();

  return (
    <Screen testID="screen-forgot-password">
      <AppText variant="title" accessibilityRole="header">
        {t('auth.forgot.title')}
      </AppText>
      <AppText tone="muted">{t('auth.forgot.subtitle')}</AppText>
      {state.sent ? (
        <InlineNotification kind="success" message={t('auth.forgot.sent')} testID="forgot-sent" />
      ) : null}
      {state.formError ? <InlineNotification kind="error" message={t(state.formError)} /> : null}
      <TextField
        testID="input-email"
        label={t('auth.forgot.email')}
        value={state.email}
        onChangeText={actions.setEmail}
        error={state.emailError && t(state.emailError)}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <Button
        testID="btn-send-reset"
        label={t('auth.forgot.submit')}
        onPress={() => void actions.submit()}
        loading={state.submitting}
        size="field"
      />
      <Button
        testID="btn-back-login"
        variant="text"
        label={t('auth.forgot.backToLogin')}
        onPress={actions.goBack}
      />
    </Screen>
  );
}
