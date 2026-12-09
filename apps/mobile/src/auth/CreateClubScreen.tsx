import { useI18n } from '../i18n';
import { AppText, Button, InlineNotification, Screen, TextField } from '../ui/components';
import { useCreateClubViewModel } from './useCreateClubViewModel';

export function CreateClubScreen() {
  const { t } = useI18n();
  const { state, actions } = useCreateClubViewModel();
  const err = (key: keyof typeof state.errors) => {
    const k = state.errors[key];
    return k ? t(k) : undefined;
  };

  return (
    <Screen testID="screen-create-club">
      <AppText variant="title" accessibilityRole="header">
        {t('onboarding.createClub.title')}
      </AppText>
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="create-club-error" />
      ) : null}
      <AppText variant="subtitle">{t('onboarding.createClub.clubData')}</AppText>
      <TextField
        testID="input-club-nombre"
        label={t('onboarding.createClub.clubNombre')}
        value={state.clubNombre}
        onChangeText={(v) => actions.setField('clubNombre', v)}
        error={err('clubNombre')}
        autoCapitalize="words"
        maxLength={100}
      />
      <TextField
        testID="input-club-nombre-corto"
        label={t('onboarding.createClub.clubNombreCorto')}
        value={state.clubNombreCorto}
        onChangeText={(v) => actions.setField('clubNombreCorto', v)}
        error={err('clubNombreCorto')}
        maxLength={30}
      />
      <AppText variant="subtitle">{t('onboarding.yourData')}</AppText>
      <TextField
        testID="input-nombre"
        label={t('onboarding.nombre')}
        value={state.nombre}
        onChangeText={(v) => actions.setField('nombre', v)}
        error={err('nombre')}
        autoCapitalize="words"
        autoComplete="name"
      />
      <TextField
        testID="input-apellidos"
        label={t('onboarding.apellidos')}
        value={state.apellidos}
        onChangeText={(v) => actions.setField('apellidos', v)}
        error={err('apellidos')}
        autoCapitalize="words"
      />
      <Button
        testID="btn-submit-create-club"
        label={t('onboarding.createClub.submit')}
        onPress={() => void actions.submit()}
        loading={state.submitting}
        size="field"
      />
    </Screen>
  );
}
