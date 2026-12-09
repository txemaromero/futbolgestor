import { useI18n } from '../i18n';
import { AppText, Button, Card, InlineNotification, Screen, TextField } from '../ui/components';
import { useJoinClubViewModel } from './useJoinClubViewModel';

export function JoinClubScreen() {
  const { t } = useI18n();
  const { state, actions } = useJoinClubViewModel();

  return (
    <Screen testID="screen-join-club">
      <AppText variant="title" accessibilityRole="header">
        {t('onboarding.joinClub.title')}
      </AppText>
      <AppText tone="muted">{t('onboarding.joinHint')}</AppText>
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="join-club-error" />
      ) : null}
      <TextField
        testID="input-invitation-code"
        label={t('onboarding.joinClub.code')}
        value={state.code}
        onChangeText={actions.setCode}
        error={state.codeError && t(state.codeError)}
        autoCapitalize="characters"
        autoComplete="off"
        maxLength={12}
        onSubmitEditing={() => void actions.lookup()}
      />
      {!state.club ? (
        <Button
          testID="btn-lookup-club"
          variant="secondary"
          label={t('onboarding.joinClub.lookup')}
          onPress={() => void actions.lookup()}
          loading={state.submitting}
        />
      ) : (
        <Card testID="card-club-found">
          <AppText variant="label" tone="success">
            {t('onboarding.joinClub.found', { club: state.club.clubNombre })}
          </AppText>
          <AppText variant="subtitle">{t('onboarding.yourData')}</AppText>
          <TextField
            testID="input-nombre"
            label={t('onboarding.nombre')}
            value={state.nombre}
            onChangeText={actions.setNombre}
            error={state.errors.nombre && t(state.errors.nombre)}
            autoCapitalize="words"
            autoComplete="name"
          />
          <TextField
            testID="input-apellidos"
            label={t('onboarding.apellidos')}
            value={state.apellidos}
            onChangeText={actions.setApellidos}
            error={state.errors.apellidos && t(state.errors.apellidos)}
            autoCapitalize="words"
          />
          <Button
            testID="btn-send-join-request"
            label={t('onboarding.joinClub.submit')}
            onPress={() => void actions.submit()}
            loading={state.submitting}
            size="field"
          />
        </Card>
      )}
    </Screen>
  );
}
