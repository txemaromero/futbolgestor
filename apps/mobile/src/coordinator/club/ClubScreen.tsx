import { StyleSheet, View } from 'react-native';

import {
  COLORES_SUGERIDOS,
  type Equipaciones,
  type PrendaEquipacion,
} from '../../domain/coordinador/club';
import { useI18n } from '../../i18n';
import {
  AppText,
  Button,
  Card,
  ColorField,
  ConfirmModal,
  Escudo,
  InlineNotification,
  KitIcon,
  LoadingState,
  Screen,
  SelectList,
  TextField,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { ZONAS_HORARIAS, type ZonaHorariaClub } from '../../models';
import { useClubViewModel, type CampoTexto } from './useClubViewModel';

const EQUIPACIONES: (keyof Equipaciones)[] = ['principal', 'secundaria'];
const PRENDAS: PrendaEquipacion[] = ['camiseta', 'pantalon', 'medias'];
/** Nombre de cada zona horaria (BL-20). */
const NOMBRE_ZONA = {
  'Europe/Madrid': 'peninsula',
  'Atlantic/Canary': 'canarias',
} as const satisfies Record<ZonaHorariaClub, string>;

const CONFIG: CampoTexto[] = [
  'max_jugadores_equipo',
  'amarillas_para_sancion',
  'partidos_sancion_roja',
  'horas_cierre_convocatoria',
];

/** Club e identidad (§8.2). */
export function ClubScreen() {
  const { t } = useI18n();
  const { state, actions } = useClubViewModel();
  if (state.loading) return <LoadingState label={t('common.loading')} testID="screen-club" />;
  const { form } = state;
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  const texto = (campo: CampoTexto, extra: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField
      testID={`input-club-${campo.replace(/_/g, '-')}`}
      label={t(`coordinador.club.campos.${campo}`)}
      value={form[campo]}
      onChangeText={(v) => actions.setField(campo, v)}
      error={err(campo)}
      {...extra}
    />
  );

  return (
    <Screen
      testID="screen-club"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-club"
          label={t('common.save')}
          onPress={() => void actions.save()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="club-error" />
      ) : null}

      <Card title={t('coordinador.club.identidad')}>
        <View style={styles.center}>
          <Escudo
            testID="escudo-preview"
            nombre={form.nombre_corto || form.nombre}
            colores={form.equipaciones.principal}
            logoUrl={state.logoUrl}
            accessibilityLabel={t('coordinador.club.escudoDe', { club: form.nombre })}
          />
          <Button
            testID="btn-cambiar-escudo"
            variant="secondary"
            icon="image-outline"
            label={t('coordinador.club.cambiarEscudo')}
            onPress={() => void actions.cambiarEscudo()}
          />
        </View>
      </Card>

      <Card title={t('coordinador.club.datos')}>
        {texto('nombre', { maxLength: 100, autoCapitalize: 'words' })}
        {texto('nombre_corto', { maxLength: 30 })}
        {texto('nif', { maxLength: 20, autoCapitalize: 'characters' })}
        {texto('email', {
          keyboardType: 'email-address',
          autoCapitalize: 'none',
          autoComplete: 'email',
        })}
        {texto('telefono', { keyboardType: 'phone-pad', autoComplete: 'tel' })}
        {texto('direccion', { maxLength: 300 })}
      </Card>

      <Card title={t('coordinador.club.configuracion')}>
        {CONFIG.map((campo) => (
          <View key={campo}>{texto(campo, { keyboardType: 'number-pad', maxLength: 3 })}</View>
        ))}
        <AppText variant="label">{t('coordinador.club.zonaHoraria')}</AppText>
        <SelectList
          testID="club-zona-horaria"
          options={ZONAS_HORARIAS.map((z) => ({
            value: z,
            label: t(`coordinador.club.zonas.${NOMBRE_ZONA[z]}`),
          }))}
          selected={form.zona_horaria}
          onSelect={actions.setZonaHoraria}
        />
        <AppText variant="caption" tone="muted">
          {t('coordinador.club.zonaHorariaAyuda')}
        </AppText>
      </Card>

      {EQUIPACIONES.map((equipacion) => (
        <Card
          key={equipacion}
          title={t(`coordinador.club.${equipacion}`)}
          testID={`card-${equipacion}`}
        >
          <View style={styles.center}>
            <KitIcon
              colores={form.equipaciones[equipacion]}
              accessibilityLabel={t(`coordinador.club.${equipacion}`)}
            />
          </View>
          {PRENDAS.map((prenda) => (
            <ColorField
              key={prenda}
              testID={`color-${equipacion}-${prenda}`}
              label={t(`coordinador.club.prendas.${prenda}`)}
              value={form.equipaciones[equipacion][prenda]}
              onChange={(c) => actions.setColor(equipacion, prenda, c)}
              swatches={COLORES_SUGERIDOS}
              hexLabel={t('coordinador.club.hex')}
            />
          ))}
        </Card>
      ))}
      {err('equipaciones') ? (
        <AppText tone="error" testID="club-error-colores">
          {err('equipaciones')}
        </AppText>
      ) : null}

      <Card title={t('coordinador.club.codigo')}>
        <AppText variant="display" testID="codigo-invitacion" center>
          {state.codigo}
        </AppText>
        <AppText tone="muted">{t('coordinador.club.codigoAyuda')}</AppText>
        <Button
          testID="btn-regenerar-codigo"
          variant="secondary"
          icon="refresh"
          label={t('coordinador.club.regenerar')}
          onPress={actions.pedirRegenerar}
        />
      </Card>

      <ConfirmModal
        testID="modal-regenerar"
        visible={state.confirmarCodigo}
        title={t('coordinador.club.regenerar')}
        body={t('coordinador.club.regenerarConfirmar')}
        confirmLabel={t('coordinador.club.regenerar')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void actions.regenerar()}
        onCancel={actions.cancelarRegenerar}
        loading={state.submitting}
        destructive
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: spacing.sm },
});
