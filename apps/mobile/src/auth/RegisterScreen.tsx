import { StyleSheet, View } from 'react-native';

import { PASSWORD_MIN_LENGTH } from '../domain/auth/validation';
import { useI18n } from '../i18n';
import {
  AppText,
  Button,
  InlineNotification,
  PasswordField,
  PasswordRules,
  Screen,
  TextField,
} from '../ui/components';
import { useRegisterViewModel } from './useRegisterViewModel';

export function RegisterScreen() {
  const { t } = useI18n();
  const { state, actions } = useRegisterViewModel();
  const err = (key: keyof typeof state.errors) => {
    const k = state.errors[key];
    return k ? t(k) : undefined;
  };

  return (
    <Screen testID="screen-register">
      <AppText variant="title" accessibilityRole="header">
        {t('auth.register.title')}
      </AppText>
      <AppText tone="muted">{t('auth.register.subtitle')}</AppText>

      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="register-error" />
      ) : null}

      <TextField
        testID="input-email"
        label={t('auth.register.email')}
        value={state.email}
        onChangeText={(v) => actions.setField('email', v)}
        error={err('email')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <TextField
        testID="input-email-repeat"
        label={t('auth.register.emailRepeat')}
        value={state.emailRepeat}
        onChangeText={(v) => actions.setField('emailRepeat', v)}
        error={err('emailRepeat')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="off"
      />
      <PasswordField
        testID="input-password"
        label={t('auth.register.password')}
        value={state.password}
        onChangeText={(v) => actions.setField('password', v)}
        error={err('password')}
        autoComplete="new-password"
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
      />
      <PasswordRules
        title={t('auth.passwordRules.title')}
        unmet={state.unmetPasswordRules}
        labels={{
          minLength: t('auth.passwordRules.minLength', { count: PASSWORD_MIN_LENGTH }),
          uppercase: t('auth.passwordRules.uppercase'),
          digit: t('auth.passwordRules.digit'),
        }}
      />
      <PasswordField
        testID="input-password-repeat"
        label={t('auth.register.passwordRepeat')}
        value={state.passwordRepeat}
        onChangeText={(v) => actions.setField('passwordRepeat', v)}
        error={err('passwordRepeat')}
        autoComplete="new-password"
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
      />
      <Button
        testID="btn-register"
        label={t('auth.register.submit')}
        onPress={() => void actions.submit()}
        loading={state.submitting}
        size="field"
      />
      <View style={styles.footer}>
        <AppText tone="muted">{t('auth.register.haveAccount')}</AppText>
        <Button
          testID="btn-go-login"
          variant="text"
          label={t('auth.register.login')}
          onPress={actions.goToLogin}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
});
