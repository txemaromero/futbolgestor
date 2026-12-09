import { useI18n } from '../../i18n';
import { AppText, Button, Card, InlineNotification, SwitchRow } from '../../ui/components';
import { usePrivacidadViewModel } from './usePrivacidadViewModel';

/**
 * Privacidad y seguridad (§14): bloqueo con biometría (si el dispositivo la tiene), exportar
 * mis datos, política de privacidad, términos y volver a ver la introducción del rol.
 */
export function PrivacidadCard() {
  const { t } = useI18n();
  const { state, actions } = usePrivacidadViewModel();
  const { biometria } = state;
  return (
    <Card title={t('seguridad.titulo')} testID="card-privacidad">
      {biometria.disponible ? (
        <>
          <SwitchRow
            testID="switch-biometria"
            label={t(`seguridad.biometria.${biometria.metodo}`)}
            value={biometria.activada}
            onValueChange={(v) => void actions.cambiarBiometria(v)}
            disabled={biometria.cambiando}
          />
          <AppText variant="caption" tone="muted">
            {t('seguridad.biometriaAyuda', { minutos: 5 })}
          </AppText>
        </>
      ) : (
        <AppText variant="caption" tone="muted" testID="biometria-no-disponible">
          {t('seguridad.biometriaNoDisponible')}
        </AppText>
      )}
      <Button
        testID="btn-exportar-datos"
        variant="secondary"
        icon="download-outline"
        label={t('exportacion.boton')}
        loading={state.exportando}
        onPress={() => void actions.exportar()}
      />
      <AppText variant="caption" tone="muted">
        {t('exportacion.ayuda')}
      </AppText>
      {state.errorExportacion ? (
        <InlineNotification
          testID="exportacion-error"
          kind="error"
          message={t(state.errorExportacion)}
        />
      ) : null}
      <Button
        testID="btn-legal-privacidad"
        variant="text"
        label={t('legal.privacidad.titulo')}
        onPress={() => actions.abrirLegal('privacidad')}
      />
      <Button
        testID="btn-legal-terminos"
        variant="text"
        label={t('legal.terminos.titulo')}
        onPress={() => actions.abrirLegal('terminos')}
      />
      {state.hayIntroduccion ? (
        <Button
          testID="btn-repetir-introduccion"
          variant="text"
          label={t('introduccion.repetir')}
          onPress={() => void actions.repetirIntroduccion()}
        />
      ) : null}
    </Card>
  );
}
