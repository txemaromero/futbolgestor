import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { View } from 'react-native';

import { useI18n } from '../../i18n';
import type { RootStackParamList } from '../../navigation/types';
import { AppText, InlineNotification, Screen } from '../../ui/components';

const SECCIONES = [1, 2, 3, 4] as const;

/**
 * Política de privacidad y términos de uso (§14). El texto es provisional: el club, como
 * responsable del tratamiento, debe sustituirlo por el definitivo antes de publicar la app.
 */
export function LegalScreen({ route }: NativeStackScreenProps<RootStackParamList, 'Legal'>) {
  const { t } = useI18n();
  const { tipo } = route.params;
  return (
    <Screen testID={`screen-legal-${tipo}`} edges={['left', 'right', 'bottom']}>
      <AppText variant="title" accessibilityRole="header">
        {t(`legal.${tipo}.titulo`)}
      </AppText>
      <InlineNotification kind="info" message={t('legal.provisional')} />
      {SECCIONES.map((n) => (
        <View key={n} testID={`legal-${tipo}-${n}`}>
          <AppText variant="subtitle" accessibilityRole="header">
            {t(`legal.${tipo}.${n}.titulo`)}
          </AppText>
          <AppText>{t(`legal.${tipo}.${n}.texto`)}</AppText>
        </View>
      ))}
      <AppText variant="caption" tone="muted">
        {t('legal.actualizado')}
      </AppText>
    </Screen>
  );
}
