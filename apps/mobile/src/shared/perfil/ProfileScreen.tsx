import { StyleSheet, View } from 'react-native';

import { PASSWORD_MIN_LENGTH } from '../../domain/auth/validation';
import { useI18n } from '../../i18n';
import type { Language } from '../../i18n/types';
import type { PreferenciasNotificacion, Tema } from '../../models';
import {
  AppText,
  Avatar,
  Button,
  Card,
  ConfirmModal,
  InlineNotification,
  PasswordField,
  PasswordRules,
  Screen,
  SelectList,
  SwitchRow,
  TextField,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { EstadoPush } from '../bandeja/PushPermiso';
import { CicloPerfilCard } from './CicloPerfilCard';
import { PrivacidadCard } from './PrivacidadCard';
import { useChangePasswordViewModel } from './useChangePasswordViewModel';
import { useDeleteAccountViewModel } from './useDeleteAccountViewModel';
import { useProfileViewModel } from './useProfileViewModel';

const NOTIF_KEYS: (keyof PreferenciasNotificacion)[] = [
  'convocatorias',
  'cambios_evento',
  'respuestas',
  'salud',
  'recordatorios',
  'partidos',
];

export function ProfileScreen() {
  const { t } = useI18n();
  const { state, actions } = useProfileViewModel();
  const password = useChangePasswordViewModel();
  const deletion = useDeleteAccountViewModel();
  const fullName = `${state.form.nombre} ${state.form.apellidos}`.trim() || state.email;

  return (
    <Screen testID="screen-profile" edges={['left', 'right']}>
      <View style={styles.photo}>
        <Avatar
          uri={state.fotoUrl}
          name={fullName}
          accessibilityLabel={t('profile.photo')}
          testID="img-avatar"
        />
        <View style={styles.photoActions}>
          <Button
            testID="btn-photo-camera"
            variant="secondary"
            icon="camera-outline"
            label={t('profile.camera')}
            onPress={() => void actions.changePhoto('camera')}
            loading={state.uploadingPhoto}
          />
          <Button
            testID="btn-photo-gallery"
            variant="secondary"
            icon="images-outline"
            label={t('profile.gallery')}
            onPress={() => void actions.changePhoto('library')}
            disabled={state.uploadingPhoto}
          />
        </View>
      </View>

      <CicloPerfilCard />

      <Card title={t('profile.personal')}>
        <AppText variant="label">{t('profile.email')}</AppText>
        <AppText tone="muted" testID="text-email">
          {state.email}
        </AppText>
        <TextField
          testID="input-nombre"
          label={t('profile.nombre')}
          value={state.form.nombre}
          onChangeText={(v) => actions.setField('nombre', v)}
          error={state.errors.nombre && t(state.errors.nombre)}
          autoCapitalize="words"
        />
        <TextField
          testID="input-apellidos"
          label={t('profile.apellidos')}
          value={state.form.apellidos}
          onChangeText={(v) => actions.setField('apellidos', v)}
          error={state.errors.apellidos && t(state.errors.apellidos)}
          autoCapitalize="words"
        />
        <TextField
          testID="input-telefono"
          label={`${t('profile.telefono')} ${t('common.optional')}`}
          value={state.form.telefono}
          onChangeText={(v) => actions.setField('telefono', v)}
          error={state.errors.telefono && t(state.errors.telefono)}
          keyboardType="phone-pad"
        />
        {state.formError ? <InlineNotification kind="error" message={t(state.formError)} /> : null}
        <Button
          testID="btn-save-profile"
          label={t('common.save')}
          onPress={() => void actions.save()}
          loading={state.saving}
        />
      </Card>

      <Card title={t('profile.language')}>
        <SelectList<'auto' | Language>
          testID="list-language"
          selected={state.idioma ?? 'auto'}
          onSelect={(v) => void actions.setIdioma(v === 'auto' ? null : v)}
          options={[
            { value: 'auto', label: t('profile.languageAuto') },
            { value: 'es', label: t('languages.es') },
            { value: 'en', label: t('languages.en') },
          ]}
        />
      </Card>

      <Card title={t('profile.theme')}>
        <SelectList<Tema>
          testID="list-theme"
          selected={state.tema}
          onSelect={(v) => void actions.setTema(v)}
          options={[
            { value: 'system', label: t('profile.themeSystem') },
            { value: 'light', label: t('profile.themeLight') },
            { value: 'dark', label: t('profile.themeDark') },
          ]}
        />
      </Card>

      <Card title={t('profile.notifications')}>
        <EstadoPush />
        {NOTIF_KEYS.map((key) => (
          <SwitchRow
            key={key}
            testID={`input-notif-${key}`}
            label={t(`profile.notif.${key}`)}
            value={state.notificaciones[key]}
            onValueChange={(v) => void actions.setNotificacion(key, v)}
          />
        ))}
      </Card>

      <PrivacidadCard />

      <Card title={t('profile.security')}>
        <Button
          testID="btn-change-password"
          variant="secondary"
          label={t('profile.changePassword')}
          onPress={password.actions.open}
        />
        <Button
          testID="btn-sign-out"
          variant="secondary"
          label={t('common.signOut')}
          onPress={() => void actions.signOut()}
        />
        <Button
          testID="btn-delete-account"
          variant="danger"
          label={t('profile.deleteAccount')}
          onPress={() => void deletion.actions.open()}
        />
      </Card>

      <ConfirmModal
        testID="modal-change-password"
        visible={password.state.visible}
        title={t('profile.changePassword')}
        confirmLabel={t('common.save')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void password.actions.submit()}
        onCancel={password.actions.close}
        loading={password.state.submitting}
      >
        {password.state.formError ? (
          <InlineNotification kind="error" message={t(password.state.formError)} />
        ) : null}
        <PasswordField
          testID="input-current-password"
          label={t('profile.currentPassword')}
          value={password.state.current}
          onChangeText={(v) => password.actions.setField('current', v)}
          error={password.state.errors.current && t(password.state.errors.current)}
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
          autoComplete="password"
        />
        <PasswordField
          testID="input-new-password"
          label={t('profile.newPassword')}
          value={password.state.next}
          onChangeText={(v) => password.actions.setField('next', v)}
          error={password.state.errors.next && t(password.state.errors.next)}
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
          autoComplete="new-password"
        />
        <PasswordRules
          title={t('auth.passwordRules.title')}
          unmet={password.state.unmetRules}
          labels={{
            minLength: t('auth.passwordRules.minLength', { count: PASSWORD_MIN_LENGTH }),
            uppercase: t('auth.passwordRules.uppercase'),
            digit: t('auth.passwordRules.digit'),
          }}
        />
        <PasswordField
          testID="input-new-password-repeat"
          label={t('profile.newPasswordRepeat')}
          value={password.state.nextRepeat}
          onChangeText={(v) => password.actions.setField('nextRepeat', v)}
          error={password.state.errors.nextRepeat && t(password.state.errors.nextRepeat)}
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
          autoComplete="new-password"
        />
      </ConfirmModal>

      <ConfirmModal
        testID="modal-delete-account"
        visible={deletion.state.visible}
        title={t('profile.deleteTitle')}
        body={t('profile.deleteBody')}
        confirmLabel={t('profile.deleteConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void deletion.actions.confirm()}
        onCancel={deletion.actions.close}
        destructive
        confirmDisabled={!deletion.state.canConfirm}
        loading={deletion.state.submitting || deletion.state.checking}
      >
        {deletion.state.blockingClubs.length > 0 ? (
          <InlineNotification
            kind="warning"
            testID="delete-blocked"
            message={t('profile.deleteBlocked', { clubs: deletion.state.blockingClubs.join(', ') })}
          />
        ) : (
          <>
            {deletion.state.formError ? (
              <InlineNotification kind="error" message={t(deletion.state.formError)} />
            ) : null}
            <TextField
              testID="input-delete-phrase"
              label={t('profile.deletePhraseLabel', { phrase: deletion.state.phrase })}
              value={deletion.state.typedPhrase}
              onChangeText={deletion.actions.setTypedPhrase}
              autoCapitalize="characters"
              autoComplete="off"
            />
            <PasswordField
              testID="input-delete-password"
              label={t('profile.deletePassword')}
              value={deletion.state.password}
              onChangeText={deletion.actions.setPassword}
              showLabel={t('auth.showPassword')}
              hideLabel={t('auth.hidePassword')}
              autoComplete="password"
            />
          </>
        )}
      </ConfirmModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { alignItems: 'center', gap: spacing.sm },
  photoActions: {
    flexDirection: 'row',
    gap: spacing.xs,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
});
