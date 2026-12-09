import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  abrirRutaGestion,
  RUTAS_GESTION,
  type GestionNavigation,
} from '../../coordinator/navigation';
import { useRole } from '../../contexts/RoleContext';
import { gestionSectionsFor, type GestionSection } from '../../domain/roles';
import { useI18n } from '../../i18n';
import { AppText, Card, Icon, Screen } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing, touchTarget } from '../../ui/tokens';

/**
 * Pestaña Gestión (§8.9): las secciones dependen del rol activo (RF-011). Las del coordinador
 * (Fase 3) y el equipo activo, entrenamientos y partidos del entrenador (Fase 4) abren sus
 * pantallas; el resto se habilita en la fase que la implementa.
 */
export function GestionScreen() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { activeRole } = useRole();
  const navigation = useNavigation<GestionNavigation>();
  const sections = activeRole ? gestionSectionsFor(activeRole) : [];
  const rutaDe = (section: GestionSection) =>
    activeRole ? RUTAS_GESTION[activeRole][section] : undefined;

  return (
    <Screen testID="screen-gestion" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t('gestion.title')}
      </AppText>
      <Card>
        <View testID="list-gestion-sections">
          {sections.map((section) => {
            const ruta = rutaDe(section);
            return (
              <Pressable
                key={section}
                testID={`gestion-${section}`}
                accessibilityRole="button"
                accessibilityState={{ disabled: !ruta }}
                accessibilityHint={ruta ? undefined : t('common.comingSoon')}
                disabled={!ruta}
                onPress={ruta ? () => abrirRutaGestion(navigation, ruta) : undefined}
                style={[styles.row, { borderBottomColor: palette.border }]}
              >
                <AppText style={styles.label}>{t(`gestion.sections.${section}`)}</AppText>
                {ruta ? null : (
                  <AppText variant="caption" tone="muted">
                    {t('common.comingSoon')}
                  </AppText>
                )}
                <Icon name="chevron-forward" size={18} color={palette.textMuted} />
              </Pressable>
            );
          })}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.min + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { flex: 1 },
});
