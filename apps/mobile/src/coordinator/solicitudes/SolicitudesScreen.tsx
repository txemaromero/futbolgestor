import { Modal, StyleSheet, View } from 'react-native';

import { formatDate, useI18n } from '../../i18n';
import { ROLES } from '../../models';
import {
  AppText,
  Button,
  Card,
  CheckboxRow,
  ConfirmModal,
  EmptyState,
  FilterChips,
  InlineNotification,
  ListRow,
  Screen,
  SelectField,
  StatusChip,
  TextField,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing } from '../../ui/tokens';
import { ListaEstado } from '../components';
import { useSolicitudesViewModel } from './useSolicitudesViewModel';

/** Solicitudes de acceso pendientes (§8.2): aprobar o rechazar. */
export function SolicitudesScreen() {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useSolicitudesViewModel();
  const a = state.aprobando;

  return (
    <Screen testID="screen-solicitudes" edges={['left', 'right']}>
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="solicitudes-error" />
      ) : null}
      <ListaEstado loading={state.loading}>
        <Card>
          <View testID="list-solicitudes">
            {state.solicitudes.length === 0 ? (
              <EmptyState icon="mail-open-outline" title={t('coordinador.solicitudes.vacio')} />
            ) : null}
            {state.solicitudes.map((item) => (
              <View key={item.solicitud.uid} style={styles.item}>
                <ListRow
                  testID={`solicitud-${item.solicitud.uid}`}
                  title={item.solicitud.nombre}
                  subtitle={[
                    item.solicitud.email,
                    item.solicitud.creado_en
                      ? formatDate(language, item.solicitud.creado_en)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  trailing={
                    item.sugerida ? (
                      <StatusChip tone="info" label={t('coordinador.solicitudes.coincide')} />
                    ) : null
                  }
                />
                <View style={styles.acciones}>
                  <Button
                    testID={`btn-aprobar-${item.solicitud.uid}`}
                    icon="checkmark"
                    label={t('coordinador.solicitudes.aprobar')}
                    onPress={() => actions.abrirAprobar(item)}
                  />
                  <Button
                    testID={`btn-rechazar-${item.solicitud.uid}`}
                    variant="secondary"
                    icon="close"
                    label={t('coordinador.solicitudes.rechazar')}
                    onPress={() => actions.pedirRechazo(item.solicitud)}
                  />
                </View>
              </View>
            ))}
          </View>
        </Card>
      </ListaEstado>

      <Modal
        visible={a !== null}
        transparent
        animationType="slide"
        onRequestClose={actions.cerrarAprobar}
        testID="modal-aprobar"
      >
        <View style={[styles.backdrop, { backgroundColor: palette.overlay }]}>
          <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
            {a ? (
              <>
                <AppText variant="subtitle" accessibilityRole="header">
                  {t('coordinador.solicitudes.aprobarTitulo', { email: a.solicitud.email })}
                </AppText>
                <FilterChips
                  testID="aprobar-modo"
                  label={t('coordinador.solicitudes.asociar')}
                  options={[
                    { value: 'existente' as const, label: t('coordinador.solicitudes.existente') },
                    { value: 'nueva' as const, label: t('coordinador.solicitudes.nueva') },
                  ]}
                  selected={a.modo}
                  onSelect={(m) => m && actions.setModo(m)}
                />
                {a.modo === 'existente' ? (
                  <SelectField
                    testID="select-persona-existente"
                    label={t('coordinador.solicitudes.persona')}
                    placeholder={t('coordinador.elegir')}
                    value={a.personaUid}
                    items={state.candidatas}
                    onChange={(v) => v && actions.elegirPersona(v)}
                    searchPlaceholder={t('coordinador.buscar')}
                    clearLabel={t('coordinador.limpiar')}
                    closeLabel={t('common.close')}
                    emptyLabel={t('coordinador.sinResultados')}
                  />
                ) : (
                  <>
                    <TextField
                      testID="input-aprobar-nombre"
                      label={t('onboarding.nombre')}
                      value={a.nombre}
                      onChangeText={actions.setNombre}
                    />
                    <TextField
                      testID="input-aprobar-apellidos"
                      label={t('onboarding.apellidos')}
                      value={a.apellidos}
                      onChangeText={actions.setApellidos}
                    />
                    {ROLES.map((r) => (
                      <CheckboxRow
                        key={r}
                        testID={`check-aprobar-${r}`}
                        label={t(`roles.${r}`)}
                        checked={a.roles.includes(r)}
                        onToggle={() => actions.toggleRol(r)}
                      />
                    ))}
                  </>
                )}
                {state.validacion ? (
                  <InlineNotification
                    kind="warning"
                    message={t(state.validacion)}
                    testID="aprobar-validacion"
                  />
                ) : null}
                <Button
                  testID="btn-confirmar-aprobar"
                  label={t('coordinador.solicitudes.aprobar')}
                  onPress={() => void actions.aprobar()}
                  loading={state.submitting}
                />
                <Button
                  testID="btn-cancelar-aprobar"
                  variant="secondary"
                  label={t('common.cancel')}
                  onPress={actions.cerrarAprobar}
                  disabled={state.submitting}
                />
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      <ConfirmModal
        testID="modal-rechazar"
        visible={state.rechazando !== null}
        title={t('coordinador.solicitudes.rechazar')}
        body={
          state.rechazando
            ? t('coordinador.solicitudes.rechazarConfirmar', { email: state.rechazando.email })
            : undefined
        }
        confirmLabel={t('coordinador.solicitudes.rechazar')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void actions.rechazar()}
        onCancel={actions.cancelarRechazo}
        loading={state.submitting}
        destructive
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { gap: spacing.xs, paddingBottom: spacing.xs },
  acciones: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
