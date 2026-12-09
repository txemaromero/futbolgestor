import { StyleSheet, View } from 'react-native';

import { useI18n } from '../i18n';
import {
  AppText,
  Button,
  InlineNotification,
  PasswordField,
  Screen,
  TextField,
} from '../ui/components';
import { spacing } from '../ui/tokens';
import { useLoginViewModel } from './useLoginViewModel';

export function LoginScreen() {
  const { t } = useI18n();
  const { state, actions } = useLoginViewModel();

  return (
    <Screen testID="screen-login">
      <View style={styles.header}>
        <AppText variant="display" accessibilityRole="header">
          {t('app.name')}
        </AppText>
        <AppText tone="muted">{t('app.tagline')}</AppText>
      </View>
      <AppText variant="title" accessibilityRole="header">
        {t('auth.login.title')}
      </AppText>
      <AppText tone="muted">{t('auth.login.subtitle')}</AppText>

      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="login-error" />
      ) : null}

      <TextField
        testID="input-email"
        label={t('auth.login.email')}
        value={state.email}
        onChangeText={actions.setEmail}
        error={state.errors.email && t(state.errors.email)}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <PasswordField
        testID="input-password"
        label={t('auth.login.password')}
        value={state.password}
        onChangeText={actions.setPassword}
        error={state.errors.password && t(state.errors.password)}
        autoComplete="password"
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
        onSubmitEditing={() => void actions.submit()}
      />
      <Button
        testID="btn-login"
        label={state.submitting ? t('auth.login.signingIn') : t('auth.login.submit')}
        onPress={() => void actions.submit()}
        loading={state.submitting}
        size="field"
      />
      <Button
        testID="btn-forgot-password"
        variant="text"
        label={t('auth.login.forgot')}
        onPress={actions.goToForgotPassword}
      />
      <View style={styles.footer}>
        <AppText tone="muted">{t('auth.login.noAccount')}</AppText>
        <Button
          testID="btn-go-register"
          variant="text"
          label={t('auth.login.register')}
          onPress={actions.goToRegister}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4, marginBottom: spacing.sm, marginTop: spacing.md },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
});
