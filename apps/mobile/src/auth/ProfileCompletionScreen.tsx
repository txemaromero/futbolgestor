import { StyleSheet, View } from 'react-native';

import { useI18n } from '../i18n';
import {
  AppText,
  Button,
  CheckboxRow,
  InlineNotification,
  Screen,
  TextField,
} from '../ui/components';
import { useProfileCompletionViewModel } from './useProfileCompletionViewModel';

export function ProfileCompletionScreen() {
  const { t } = useI18n();
  const { state, actions } = useProfileCompletionViewModel();
  const err = (key: keyof typeof state.errors) => {
    const k = state.errors[key];
    return k ? t(k) : undefined;
  };

  return (
    <Screen testID="screen-profile-completion">
      <AppText variant="title" accessibilityRole="header">
        {t('profileCompletion.title')}
      </AppText>
      <AppText tone="muted">{t('profileCompletion.subtitle')}</AppText>
      {state.formError ? <InlineNotification kind="error" message={t(state.formError)} /> : null}
      <TextField
        testID="input-nombre"
        label={t('profile.nombre')}
        value={state.nombre}
        onChangeText={(v) => actions.setField('nombre', v)}
        error={err('nombre')}
        autoCapitalize="words"
        autoComplete="name"
      />
      <TextField
        testID="input-apellidos"
        label={t('profile.apellidos')}
        value={state.apellidos}
        onChangeText={(v) => actions.setField('apellidos', v)}
        error={err('apellidos')}
        autoCapitalize="words"
      />
      <TextField
        testID="input-telefono"
        label={`${t('profileCompletion.telefono')} ${t('common.optional')}`}
        value={state.telefono}
        onChangeText={(v) => actions.setField('telefono', v)}
        error={err('telefono')}
        keyboardType="phone-pad"
        autoComplete="tel"
      />
      <CheckboxRow
        testID="input-accept-terms"
        label={t('profileCompletion.accept')}
        checked={state.accepted}
        onToggle={actions.toggleAccepted}
        error={err('accepted')}
      />
      <View style={styles.enlaces}>
        <Button
          testID="btn-legal-privacidad"
          variant="text"
          label={t('profileCompletion.privacy')}
          onPress={() => actions.abrirLegal('privacidad')}
        />
        <Button
          testID="btn-legal-terminos"
          variant="text"
          label={t('profileCompletion.terms')}
          onPress={() => actions.abrirLegal('terminos')}
        />
      </View>
      <Button
        testID="btn-complete-profile"
        label={t('profileCompletion.submit')}
        onPress={() => void actions.submit()}
        loading={state.submitting}
        size="field"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  enlaces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});
