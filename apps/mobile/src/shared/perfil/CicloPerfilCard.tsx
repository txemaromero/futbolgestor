import { useI18n } from '../../i18n';
import { AppText, Card, SwitchRow } from '../../ui/components';
import { useCicloPerfilViewModel } from './useCicloPerfilViewModel';

/**
 * Preferencia de la jugadora (§8.6): en equipos mixtos, registrar la fase del ciclo menstrual
 * en el bienestar previo. Solo con el rol jugador.
 */
export function CicloPerfilCard() {
  const { t } = useI18n();
  const { state, actions } = useCicloPerfilViewModel();
  if (!state.visible) return null;
  return (
    <Card title={t('bienestar.titulo')} testID="card-ciclo-perfil">
      <SwitchRow
        testID="switch-fase-menstrual"
        label={t('bienestar.perfil.faseMenstrual')}
        value={state.activado}
        onValueChange={(v) => void actions.cambiar(v)}
        disabled={state.cargando || state.submitting}
      />
      <AppText variant="caption" tone="muted">
        {t('bienestar.perfil.faseMenstrualAyuda')}
      </AppText>
    </Card>
  );
}
