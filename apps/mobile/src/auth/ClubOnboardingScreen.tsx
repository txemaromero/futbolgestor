import { useNavigation } from '@react-navigation/native';

import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../i18n';
import type { RootNavigation } from '../navigation/types';
import { AppText, Button, Card, Screen } from '../ui/components';

/** Usuario sin club (§7.1): crear un club nuevo o unirse con un código. */
export function ClubOnboardingScreen() {
  const { t } = useI18n();
  const navigation = useNavigation<RootNavigation>();
  const { signOut } = useAuth();

  return (
    <Screen testID="screen-club-onboarding">
      <AppText variant="title" accessibilityRole="header">
        {t('onboarding.title')}
      </AppText>
      <AppText tone="muted">{t('onboarding.subtitle')}</AppText>
      <Card>
        <AppText tone="muted">{t('onboarding.joinHint')}</AppText>
        <Button
          testID="btn-join-club"
          label={t('onboarding.join')}
          icon="key-outline"
          size="field"
          onPress={() => navigation.navigate('JoinClub')}
        />
      </Card>
      <Card>
        <AppText tone="muted">{t('onboarding.createHint')}</AppText>
        <Button
          testID="btn-create-club"
          variant="secondary"
          label={t('onboarding.create')}
          icon="add-circle-outline"
          size="field"
          onPress={() => navigation.navigate('CreateClub')}
        />
      </Card>
      <Button
        testID="btn-sign-out"
        variant="text"
        label={t('common.signOut')}
        onPress={() => void signOut()}
      />
    </Screen>
  );
}
