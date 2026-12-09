import { StyleSheet, View } from 'react-native';

import { nombreCompleto } from '../../domain/coordinador/personas';
import { useI18n } from '../../i18n';
import {
  GENEROS_PERSONA,
  POSICIONES,
  ROLES,
  type EstadoPersona,
  type PieDominante,
} from '../../models';
import {
  AppText,
  Avatar,
  Button,
  Card,
  CheckboxRow,
  ConfirmModal,
  DateField,
  EmptyState,
  FilterChips,
  InlineNotification,
  ListRow,
  LoadingState,
  RoleBadge,
  Screen,
  SearchableSelectModal,
  SearchBar,
  SelectField,
  StatusChip,
  TextField,
  VirtualList,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { spacing } from '../../ui/tokens';
import { NuevoButton } from '../components';
import type { GestionScreenProps } from '../navigation';
import {
  usePersonaFormViewModel,
  usePersonasViewModel,
  type TipoVinculo,
} from './usePersonasViewModel';

const ESTADOS: EstadoPersona[] = ['activo', 'inactivo', 'baja'];
const PIES: PieDominante[] = ['derecho', 'izquierdo', 'ambos'];

/** Personas del club (§8.2): búsqueda y filtros sobre una lista virtualizada (RNF-001). */
export function PersonasScreen() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = usePersonasViewModel();
  return (
    <Screen testID="screen-personas" edges={['left', 'right']} scroll={false} padded={false}>
      <VirtualList
        testID="list-personas"
        data={state.loading ? [] : state.personas}
        keyExtractor={(p) => p.uid}
        gap={0}
        header={
          <>
            <NuevoButton
              testID="btn-nueva-persona"
              label={t('coordinador.personas.nueva')}
              onPress={actions.nueva}
            />
            <SearchBar
              testID="input-buscar-persona"
              value={state.filtros.texto}
              onChangeText={(v) => actions.setFiltro('texto', v)}
              placeholder={t('coordinador.personas.buscar')}
              clearLabel={t('coordinador.limpiar')}
            />
            <FilterChips
              testID="filtro-rol"
              label={t('coordinador.personas.rol')}
              options={ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) }))}
              selected={state.filtros.rol}
              onSelect={(v) => actions.setFiltro('rol', v)}
            />
            <FilterChips
              testID="filtro-estado"
              label={t('coordinador.personas.estado')}
              options={[...ESTADOS, 'bloqueado' as const].map((e) => ({
                value: e,
                label: t(`coordinador.personas.estados.${e}`),
              }))}
              selected={state.filtros.estado}
              onSelect={(v) => actions.setFiltro('estado', v)}
            />
            {state.equipos.length > 0 ? (
              <FilterChips
                testID="filtro-equipo"
                label={t('coordinador.equipo')}
                options={state.equipos.map((e) => ({ value: e.uid, label: e.nombre }))}
                selected={state.filtros.equipoUid}
                onSelect={(v) => actions.setFiltro('equipoUid', v)}
              />
            ) : null}
            {state.categorias.length > 0 ? (
              <FilterChips
                testID="filtro-categoria-persona"
                label={t('coordinador.categoria')}
                options={state.categorias.map((c) => ({ value: c.uid, label: c.nombre }))}
                selected={state.filtros.categoriaUid}
                onSelect={(v) => actions.setFiltro('categoriaUid', v)}
              />
            ) : null}
            <AppText variant="caption" tone="muted" testID="personas-total">
              {t('coordinador.personas.mostrando', {
                n: state.personas.length,
                total: state.total,
              })}
            </AppText>
          </>
        }
        empty={
          state.loading ? (
            <LoadingState label={t('common.loading')} />
          ) : (
            <EmptyState icon="person-outline" title={t('coordinador.sinResultados')} />
          )
        }
        renderItem={(p) => (
          <View style={[styles.fila, { backgroundColor: palette.surface }]}>
            <ListRow
              testID={`persona-${p.uid}`}
              title={nombreCompleto(p)}
              subtitle={p.roles.map((r) => t(`roles.${r}`)).join(', ')}
              leading={
                <Avatar
                  uri={p.foto_url}
                  name={nombreCompleto(p)}
                  size={40}
                  accessibilityLabel={nombreCompleto(p)}
                />
              }
              trailing={
                p.bloqueado ? (
                  <StatusChip tone="error" label={t('coordinador.personas.estados.bloqueado')} />
                ) : p.estado !== 'activo' ? (
                  <StatusChip label={t(`coordinador.personas.estados.${p.estado}`)} />
                ) : null
              }
              onPress={() => actions.abrir(p.uid)}
            />
          </View>
        )}
      />
    </Screen>
  );
}

export function PersonaFormScreen({ route }: GestionScreenProps<'PersonaForm'>) {
  const { t, language } = useI18n();
  const { state, actions } = usePersonaFormViewModel(route.params?.personaUid);
  if (state.loading)
    return <LoadingState label={t('common.loading')} testID="screen-persona-form" />;
  const { form } = state;
  const err = (k: keyof typeof state.errors) => {
    const key = state.errors[k];
    return key ? t(key) : undefined;
  };
  const select = {
    searchPlaceholder: t('coordinador.buscar'),
    clearLabel: t('coordinador.limpiar'),
    closeLabel: t('common.close'),
    emptyLabel: t('coordinador.sinResultados'),
  };
  const nombre = `${form.nombre} ${form.apellidos}`.trim();
  const vinculos: { tipo: TipoVinculo; visible: boolean; personas: typeof state.familiares }[] = [
    { tipo: 'familiares', visible: form.roles.includes('jugador'), personas: state.familiares },
    { tipo: 'tutelados', visible: form.roles.includes('familiar'), personas: state.tutelados },
  ];

  return (
    <Screen
      testID="screen-persona-form"
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-persona"
          label={t('common.save')}
          onPress={() => void actions.save()}
          loading={state.submitting}
          size="field"
        />
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {state.editando ? nombre : t('coordinador.personas.nueva')}
      </AppText>
      {state.formError ? (
        <InlineNotification kind="error" message={t(state.formError)} testID="form-error" />
      ) : null}

      {state.persona ? (
        <Card>
          <View style={styles.foto}>
            <Avatar
              uri={state.persona.foto_url}
              name={nombre}
              accessibilityLabel={t('coordinador.personas.foto')}
            />
            <View style={styles.flex}>
              <AppText variant="caption" tone="muted">
                {state.tieneCuenta
                  ? t('coordinador.personas.conCuenta')
                  : t('coordinador.personas.sinCuenta')}
              </AppText>
              <Button
                testID="btn-foto-galeria"
                variant="text"
                icon="image-outline"
                label={t('profile.gallery')}
                onPress={() => void actions.cambiarFoto('library')}
              />
              <Button
                testID="btn-foto-camara"
                variant="text"
                icon="camera-outline"
                label={t('profile.camera')}
                onPress={() => void actions.cambiarFoto('camera')}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <Card title={t('coordinador.personas.datosBasicos')}>
        <TextField
          testID="input-persona-nombre"
          label={t('onboarding.nombre')}
          value={form.nombre}
          onChangeText={(v) => actions.set('nombre', v)}
          error={err('nombre')}
          autoCapitalize="words"
          maxLength={100}
        />
        <TextField
          testID="input-persona-apellidos"
          label={t('onboarding.apellidos')}
          value={form.apellidos}
          onChangeText={(v) => actions.set('apellidos', v)}
          error={err('apellidos')}
          autoCapitalize="words"
          maxLength={150}
        />
        <TextField
          testID="input-persona-email"
          label={t('coordinador.personas.email')}
          value={form.email}
          onChangeText={(v) => actions.set('email', v)}
          error={err('email')}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <AppText variant="label">{t('coordinador.personas.roles')}</AppText>
        <View testID="persona-roles">
          {ROLES.map((r) => (
            <CheckboxRow
              key={r}
              testID={`check-rol-${r}`}
              label={t(`roles.${r}`)}
              checked={form.roles.includes(r)}
              onToggle={() => actions.toggleRol(r)}
            />
          ))}
        </View>
        {err('roles') ? (
          <AppText tone="error" variant="caption" testID="persona-roles-error">
            {err('roles')}
          </AppText>
        ) : null}
        <View style={styles.badges}>
          {form.roles.map((r) => (
            <RoleBadge key={r} label={t(`roles.${r}`)} />
          ))}
        </View>
        <FilterChips
          testID="persona-estado"
          label={t('coordinador.personas.estado')}
          options={ESTADOS.map((e) => ({
            value: e,
            label: t(`coordinador.personas.estados.${e}`),
          }))}
          selected={form.estado}
          onSelect={(e) => e && actions.set('estado', e)}
        />
      </Card>

      {form.roles.includes('jugador') ? (
        <Card title={t('coordinador.personas.deportivos')}>
          <TextField
            testID="input-persona-dorsal"
            label={t('coordinador.personas.dorsal')}
            value={form.numero_camiseta}
            onChangeText={(v) => actions.set('numero_camiseta', v)}
            error={err('numero_camiseta')}
            keyboardType="number-pad"
            maxLength={2}
          />
          <SelectField
            {...select}
            testID="select-persona-posicion"
            label={t('coordinador.personas.posicion')}
            placeholder={t('coordinador.elegir')}
            noneLabel={t('coordinador.ninguna')}
            value={form.posicion_habitual}
            items={POSICIONES.map((p) => ({ value: p, label: t(`coordinador.posiciones.${p}`) }))}
            onChange={(v) =>
              actions.set('posicion_habitual', v ? (v as typeof form.posicion_habitual) : null)
            }
          />
          <FilterChips
            testID="persona-pie"
            label={t('coordinador.personas.pie')}
            options={PIES.map((p) => ({ value: p, label: t(`coordinador.personas.pies.${p}`) }))}
            selected={form.pie_dominante}
            onSelect={(p) => actions.set('pie_dominante', p)}
          />
        </Card>
      ) : null}

      <Card title={t('coordinador.personas.privados')}>
        <AppText variant="caption" tone="muted">
          {t('coordinador.personas.privadosAyuda')}
        </AppText>
        <DateField
          testID="input-persona-nacimiento"
          label={t('coordinador.personas.fechaNacimiento')}
          value={form.fecha_nacimiento}
          onChange={(d) => actions.set('fecha_nacimiento', d)}
          placeholder={t('coordinador.elegirFecha')}
          doneLabel={t('common.confirm')}
          language={language}
          maximumDate={new Date()}
          error={err('fecha_nacimiento')}
        />
        {form.roles.includes('jugador') ? (
          <FilterChips
            testID="persona-genero"
            label={t('coordinador.personas.genero')}
            options={GENEROS_PERSONA.map((g) => ({
              value: g,
              label: t(`coordinador.generos.${g}`),
            }))}
            selected={form.genero}
            onSelect={(g) => actions.set('genero', g)}
          />
        ) : null}
        {form.roles.includes('jugador') ? (
          <AppText variant="caption" tone="muted">
            {t('coordinador.personas.generoAyuda')}
          </AppText>
        ) : null}
        <TextField
          testID="input-persona-telefono"
          label={t('profile.telefono')}
          value={form.telefono}
          onChangeText={(v) => actions.set('telefono', v)}
          error={err('telefono')}
          keyboardType="phone-pad"
        />
        <TextField
          testID="input-persona-direccion"
          label={t('coordinador.personas.direccion')}
          value={form.direccion}
          onChangeText={(v) => actions.set('direccion', v)}
          error={err('direccion')}
          maxLength={300}
        />
        <TextField
          testID="input-persona-contacto"
          label={t('coordinador.personas.contactoNombre')}
          value={form.contacto_nombre}
          onChangeText={(v) => actions.set('contacto_nombre', v)}
        />
        <TextField
          testID="input-persona-contacto-tel"
          label={t('coordinador.personas.contactoTelefono')}
          value={form.contacto_telefono}
          onChangeText={(v) => actions.set('contacto_telefono', v)}
          keyboardType="phone-pad"
        />
        <TextField
          testID="input-persona-alergias"
          label={t('coordinador.personas.alergias')}
          value={form.alergias}
          onChangeText={(v) => actions.set('alergias', v)}
          error={err('alergias')}
          maxLength={2000}
        />
        {state.menor && form.roles.includes('jugador') ? (
          <CheckboxRow
            testID="check-consentimiento"
            label={t('coordinador.personas.consentimiento')}
            checked={form.consentimiento}
            onToggle={() => actions.set('consentimiento', !form.consentimiento)}
            error={err('consentimiento')}
          />
        ) : null}
      </Card>

      {state.persona
        ? vinculos
            .filter((v) => v.visible)
            .map((v) => (
              <Card
                key={v.tipo}
                title={t(`coordinador.personas.${v.tipo}`)}
                testID={`card-${v.tipo}`}
              >
                {v.personas.length === 0 ? (
                  <AppText tone="muted">{t('coordinador.personas.sinVinculos')}</AppText>
                ) : null}
                {v.personas.map((p) => (
                  <ListRow
                    key={p.uid}
                    testID={`vinculo-${p.uid}`}
                    title={nombreCompleto(p)}
                    trailing={
                      <Button
                        testID={`btn-desvincular-${p.uid}`}
                        variant="text"
                        icon="unlink-outline"
                        label={t('coordinador.personas.desvincular')}
                        onPress={() => void actions.vincular(v.tipo, p.uid)}
                      />
                    }
                  />
                ))}
                <Button
                  testID={`btn-vincular-${v.tipo}`}
                  variant="secondary"
                  icon="link-outline"
                  label={t('coordinador.personas.vincular')}
                  onPress={() => actions.abrirSelector(v.tipo)}
                />
              </Card>
            ))
        : null}

      {state.persona ? (
        <Button
          testID="btn-bloquear"
          variant={state.persona.bloqueado ? 'secondary' : 'danger'}
          icon={state.persona.bloqueado ? 'lock-open-outline' : 'lock-closed-outline'}
          label={t(
            state.persona.bloqueado
              ? 'coordinador.personas.desbloquear'
              : 'coordinador.personas.bloquear',
          )}
          onPress={actions.pedirBloqueo}
        />
      ) : null}

      <SearchableSelectModal
        {...select}
        testID="modal-vincular"
        visible={state.selector !== null}
        title={t('coordinador.personas.vincular')}
        items={
          state.selector === 'familiares' ? state.candidatosFamiliares : state.candidatosTutelados
        }
        selected={(state.selector === 'familiares' ? state.familiares : state.tutelados).map(
          (p) => p.uid,
        )}
        onSelect={(uid) => {
          if (state.selector) void actions.vincular(state.selector, uid);
          actions.cerrarSelector();
        }}
        onClose={actions.cerrarSelector}
      />
      <ConfirmModal
        testID="modal-bloqueo"
        visible={state.confirmarBloqueo}
        title={t(
          state.persona?.bloqueado
            ? 'coordinador.personas.desbloquear'
            : 'coordinador.personas.bloquear',
        )}
        body={t(
          state.persona?.bloqueado
            ? 'coordinador.personas.desbloquearConfirmar'
            : 'coordinador.personas.bloquearConfirmar',
          { nombre },
        )}
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void actions.bloquear()}
        onCancel={actions.cancelarBloqueo}
        loading={state.submitting}
        destructive={!state.persona?.bloqueado}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  foto: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  fila: { paddingHorizontal: spacing.sm },
});
