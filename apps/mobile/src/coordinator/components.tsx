import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '../i18n';
import {
  Button,
  ConfirmModal,
  FilterChips,
  InlineNotification,
  LoadingState,
  type IconName,
} from '../ui/components';
import { spacing } from '../ui/tokens';
import { useTemporadaSeleccion } from './TemporadaSeleccion';

/** Piezas comunes de las pantallas de Gestión del coordinador. */

/** Selector de la temporada con la que se trabaja (activa por defecto). */
export function TemporadaPicker({ testID = 'temporada-picker' }: { testID?: string }) {
  const { t } = useI18n();
  const { temporadas, temporadaUid, seleccionar, esActiva, editable } = useTemporadaSeleccion();
  if (!temporadas || temporadas.length === 0) return null;
  return (
    <View style={styles.picker}>
      <FilterChips
        testID={testID}
        label={t('coordinador.temporadas.seleccionada')}
        options={temporadas.map((tm) => ({
          value: tm.uid,
          label: tm.es_activa ? `${tm.nombre} · ${t('coordinador.temporadas.activa')}` : tm.nombre,
        }))}
        selected={temporadaUid}
        onSelect={(uid) => {
          if (uid) seleccionar(uid);
        }}
      />
      {!editable ? (
        <InlineNotification
          kind="info"
          message={t('coordinador.temporadas.soloLectura')}
          testID="banner-solo-lectura"
        />
      ) : !esActiva ? (
        <InlineNotification
          kind="info"
          message={t('coordinador.temporadas.noActiva')}
          testID="banner-no-activa"
        />
      ) : null}
    </View>
  );
}

/** Estado de carga o error común a las listas. */
export function ListaEstado({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error?: string | null;
  children: ReactNode;
}) {
  const { t } = useI18n();
  if (error) return <InlineNotification kind="error" message={error} testID="lista-error" />;
  if (loading) return <LoadingState label={t('common.loading')} />;
  return <>{children}</>;
}

/** Botón «Nuevo …» de las listas. */
export function NuevoButton({
  label,
  onPress,
  disabled,
  testID,
  icon = 'add',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
  icon?: IconName;
}) {
  return <Button label={label} icon={icon} onPress={onPress} disabled={disabled} testID={testID} />;
}

/** Botón «Eliminar» con confirmación (borrado lógico). */
export function BorrarConConfirmacion({
  visible,
  onPedir,
  onCancelar,
  onConfirmar,
  loading,
  testID,
}: {
  visible: boolean;
  onPedir: () => void;
  onCancelar: () => void;
  onConfirmar: () => void;
  loading?: boolean;
  testID: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <Button
        testID={`btn-${testID}`}
        variant="text"
        icon="trash-outline"
        label={t('coordinador.eliminar')}
        onPress={onPedir}
      />
      <ConfirmModal
        testID={`modal-${testID}`}
        visible={visible}
        title={t('coordinador.eliminar')}
        body={t('coordinador.eliminarConfirmar')}
        confirmLabel={t('coordinador.eliminar')}
        cancelLabel={t('common.cancel')}
        onConfirm={onConfirmar}
        onCancel={onCancelar}
        loading={loading}
        destructive
      />
    </>
  );
}

const styles = StyleSheet.create({
  picker: { gap: spacing.xs },
});
