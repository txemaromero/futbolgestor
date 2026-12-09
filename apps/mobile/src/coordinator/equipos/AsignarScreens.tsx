import { StyleSheet, View } from 'react-native';

import { formatDateTime, useI18n } from '../../i18n';
import type { GrupoPosicion } from '../../models';
import { GRUPO_POR_POSICION } from '../../models';
import {
  AppText,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  FilterChips,
  InlineNotification,
  ListRow,
  LoadingState,
  Screen,
  SearchBar,
  SectionHeader,
  StatusChip,
} from '../../ui/components';
import { spacing } from '../../ui/tokens';
import type { GestionScreenProps } from '../navigation';
import {
  useAsignarJugadoresViewModel,
  type AvisoCategoria,
  type JugadorConEdad,
} from './useAsignarJugadoresViewModel';
import { useAsignarStaffViewModel } from './useAsignarStaffViewModel';

const GRUPOS: GrupoPosicion[] = ['POR', 'DEF', 'CEN', 'DEL'];

/**
 * CU-06 «Asignar jugadores a equipo» (§8.2): «Jugadores del equipo» y «Disponibles», con los
 * cambios «Pendiente de guardar» hasta confirmar.
 */
export function AsignarJugadoresScreen({ route }: GestionScreenProps<'AsignarJugadores'>) {
  const { t } = useI18n();
  const { state, actions } = useAsignarJugadoresViewModel(route.params.equipoUid);
  if (state.loading)
    return <LoadingState label={t('common.loading')} testID="screen-asignar-jugadores" />;
  if (!state.equipo) {
    return (
      <Screen testID="screen-asignar-jugadores" edges={['left', 'right']}>
        <EmptyState icon="alert-circle-outline" title={t('errors.notFound')} />
      </Screen>
    );
  }
  /** Por qué no encaja en la categoría: la edad, el género o las dos cosas (BL-08). */
  const textoAviso = (a: AvisoCategoria) => {
    const partes: string[] = [];
    if (a.fueraEdad) {
      partes.push(
        a.edad === null
          ? t('coordinador.asignacion.avisoSinFecha', { nombre: a.jugador.nombre })
          : t('coordinador.asignacion.avisoEdad', {
              nombre: a.jugador.nombre,
              edad: a.edad,
              min: state.categoria?.edad_min ?? 0,
              max: state.categoria?.edad_max ?? 0,
            }),
      );
    }
    if (a.fueraGenero && a.jugador.genero && state.categoria) {
      partes.push(
        t('coordinador.asignacion.avisoGenero', {
          nombre: a.jugador.nombre,
          genero: t(`coordinador.generos.${a.jugador.genero}`).toLowerCase(),
          categoria: t(`coordinador.generos.${state.categoria.genero}`).toLowerCase(),
        }),
      );
    }
    return partes.join(' ');
  };
  const subtitulo = (j: JugadorConEdad) =>
    [
      j.edad !== null
        ? t('coordinador.asignacion.edad', { edad: j.edad })
        : t('coordinador.asignacion.sinFecha'),
      j.posicion ? t(`coordinador.grupos.${GRUPO_POR_POSICION[j.posicion]}`) : null,
      j.numero_camiseta !== null ? `#${j.numero_camiseta}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const nombreAnterior = (uid: string | null) =>
    state.equiposAnteriores.find((e) => e.uid === uid)?.nombre ?? null;

  return (
    <Screen
      testID="screen-asignar-jugadores"
      edges={['left', 'right']}
      footer={
        state.hayCambios ? (
          <View style={styles.footer}>
            <AppText variant="label" testID="cambios-pendientes" center>
              {t('coordinador.asignacion.pendientes', {
                anadidos: state.resumen.anadidos,
                quitados: state.resumen.quitados,
              })}
            </AppText>
            <Button
              testID="btn-guardar-cambios"
              label={t('coordinador.asignacion.guardar')}
              onPress={actions.pedirGuardar}
              size="field"
              disabled={!state.editable}
            />
            <Button
              testID="btn-descartar"
              variant="text"
              label={t('coordinador.asignacion.descartar')}
              onPress={actions.descartar}
            />
          </View>
        ) : null
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {state.equipo.nombre}
      </AppText>
      {!state.editable ? (
        <InlineNotification kind="info" message={t('coordinador.temporadas.soloLectura')} />
      ) : null}
      {state.error ? (
        <View style={styles.footer}>
          <InlineNotification kind="error" message={t(state.error)} testID="asignacion-error" />
          <Button
            testID="btn-recargar"
            variant="secondary"
            icon="refresh"
            label={t('coordinador.recargar')}
            onPress={actions.descartar}
          />
        </View>
      ) : null}

      <Card
        title={t('coordinador.asignacion.delEquipo', {
          n: state.plantilla.length,
          max: state.limite,
        })}
        testID="card-plantilla"
      >
        <View testID="list-plantilla">
          {state.plantilla.length === 0 ? (
            <EmptyState icon="people-outline" title={t('coordinador.asignacion.plantillaVacia')} />
          ) : null}
          {state.plantilla.map((j) => (
            <ListRow
              key={j.persona_uid}
              testID={`plantilla-${j.persona_uid}`}
              title={j.nombre}
              subtitle={subtitulo(j)}
              trailing={
                <View style={styles.trailing}>
                  {j.pendiente ? (
                    <StatusChip tone="warning" label={t('coordinador.asignacion.pendiente')} />
                  ) : null}
                  {j.excepcionEdad ? (
                    <StatusChip tone="error" label={t('coordinador.asignacion.excepcion')} />
                  ) : null}
                  {j.excepcionGenero ? (
                    <StatusChip tone="error" label={t('coordinador.asignacion.excepcionGenero')} />
                  ) : null}
                  {state.editable ? (
                    <Button
                      testID={`btn-quitar-${j.persona_uid}`}
                      variant="text"
                      icon="remove-circle-outline"
                      label={t('coordinador.asignacion.quitar')}
                      onPress={() => actions.quitar(j.persona_uid)}
                    />
                  ) : null}
                </View>
              }
            />
          ))}
          {state.quitados.map((j) => (
            <ListRow
              key={`q-${j.persona_uid}`}
              testID={`quitado-${j.persona_uid}`}
              title={j.nombre}
              subtitle={t('coordinador.asignacion.pendienteQuitar')}
              trailing={
                <Button
                  testID={`btn-deshacer-${j.persona_uid}`}
                  variant="text"
                  icon="arrow-undo-outline"
                  label={t('coordinador.asignacion.deshacer')}
                  onPress={() => actions.deshacer(j.persona_uid)}
                />
              }
            />
          ))}
        </View>
      </Card>

      <Card title={t('coordinador.asignacion.disponibles')} testID="card-disponibles">
        <SearchBar
          testID="input-buscar-jugador"
          value={state.filtros.texto}
          onChangeText={(v) => actions.setFiltro('texto', v)}
          placeholder={t('coordinador.asignacion.buscar')}
          clearLabel={t('coordinador.limpiar')}
        />
        <FilterChips
          testID="filtro-categoria"
          label={t('coordinador.categoria')}
          options={state.categorias.map((c) => ({ value: c.uid, label: c.nombre }))}
          selected={state.filtros.categoriaUid}
          onSelect={(v) => actions.setFiltro('categoriaUid', v)}
        />
        <FilterChips
          testID="filtro-posicion"
          label={t('coordinador.asignacion.posicion')}
          options={GRUPOS.map((g) => ({ value: g, label: t(`coordinador.grupos.${g}`) }))}
          selected={state.filtros.grupo}
          onSelect={(v) => actions.setFiltro('grupo', v)}
        />
        {state.equiposAnteriores.length > 0 ? (
          <FilterChips
            testID="filtro-anterior"
            label={t('coordinador.asignacion.equipoAnterior')}
            options={state.equiposAnteriores.map((e) => ({ value: e.uid, label: e.nombre }))}
            selected={state.filtros.equipoAnteriorUid}
            onSelect={(v) => actions.setFiltro('equipoAnteriorUid', v)}
          />
        ) : null}
        <View testID="list-disponibles">
          {state.grupos.length === 0 ? (
            <EmptyState icon="search-outline" title={t('coordinador.asignacion.sinDisponibles')} />
          ) : null}
          {state.grupos.map((g) => (
            <View key={g.categoria?.uid ?? 'sin-categoria'}>
              <SectionHeader title={g.categoria?.nombre ?? t('coordinador.sinCategoria')} />
              {g.jugadores.map((j) => (
                <ListRow
                  key={j.persona_uid}
                  testID={`disponible-${j.persona_uid}`}
                  title={j.nombre}
                  subtitle={[subtitulo(j), nombreAnterior(j.equipo_anterior_uid)]
                    .filter(Boolean)
                    .join(' · ')}
                  trailing={
                    state.editable ? (
                      <Button
                        testID={`btn-anadir-${j.persona_uid}`}
                        variant="text"
                        icon="add-circle-outline"
                        label={t('coordinador.asignacion.anadir')}
                        onPress={() => actions.anadir(j.persona_uid)}
                      />
                    ) : null
                  }
                />
              ))}
            </View>
          ))}
        </View>
      </Card>

      <ConfirmModal
        testID="modal-aviso-edad"
        visible={state.avisoEdad !== null}
        title={t(
          state.avisoEdad?.fueraEdad && state.avisoEdad.fueraGenero
            ? 'coordinador.asignacion.avisoCategoriaTitulo'
            : state.avisoEdad?.fueraGenero
              ? 'coordinador.asignacion.avisoGeneroTitulo'
              : 'coordinador.asignacion.avisoEdadTitulo',
        )}
        body={state.avisoEdad ? textoAviso(state.avisoEdad) : undefined}
        confirmLabel={t('coordinador.asignacion.asignarIgualmente')}
        cancelLabel={t('common.cancel')}
        onConfirm={actions.forzarAlta}
        onCancel={actions.cancelarAviso}
      />
      <ConfirmModal
        testID="modal-error-alta"
        visible={state.errorAlta !== null}
        title={t('coordinador.asignacion.noSePuede')}
        body={
          state.errorAlta
            ? t(`coordinador.asignacion.errores.${state.errorAlta}`, { max: state.limite })
            : undefined
        }
        confirmLabel={t('common.close')}
        cancelLabel={t('common.cancel')}
        onConfirm={actions.cerrarError}
        onCancel={actions.cerrarError}
      />
      <ConfirmModal
        testID="modal-guardar-asignacion"
        visible={state.confirmar}
        title={t('coordinador.asignacion.guardar')}
        body={t('coordinador.asignacion.confirmar', {
          anadidos: state.resumen.anadidos,
          quitados: state.resumen.quitados,
        })}
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void actions.guardar()}
        onCancel={actions.cancelarGuardar}
        loading={state.submitting}
      />
    </Screen>
  );
}

/** Asignar staff (§8.2): entrenador principal, entrenadores y ayudantes. */
export function AsignarStaffScreen({ route }: GestionScreenProps<'AsignarStaff'>) {
  const { t, language } = useI18n();
  const { state, actions } = useAsignarStaffViewModel(route.params.equipoUid);
  if (state.loading)
    return <LoadingState label={t('common.loading')} testID="screen-asignar-staff" />;
  if (!state.equipo || !state.staff) {
    return (
      <Screen testID="screen-asignar-staff" edges={['left', 'right']}>
        <EmptyState icon="alert-circle-outline" title={t('errors.notFound')} />
      </Screen>
    );
  }
  const staff = state.staff;
  const solapes = state.solapamientos.map((s) =>
    t('coordinador.staff.solape', {
      nombre: state.nombre(s.persona_uid),
      equipo: state.nombreEquipo(s.otro.equipo_uid),
      fecha: formatDateTime(language, s.evento.inicio),
    }),
  );
  return (
    <Screen
      testID="screen-asignar-staff"
      edges={['left', 'right']}
      footer={
        state.hayCambios ? (
          <View style={styles.footer}>
            <Button
              testID="btn-guardar-staff"
              label={t('coordinador.asignacion.guardar')}
              onPress={actions.pedirGuardar}
              size="field"
              disabled={!state.editable || state.errorStaff !== null}
            />
            <Button
              testID="btn-descartar-staff"
              variant="text"
              label={t('coordinador.asignacion.descartar')}
              onPress={actions.descartar}
            />
          </View>
        ) : null
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {state.equipo.nombre}
      </AppText>
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="staff-error" />
      ) : null}
      {state.errorStaff ? (
        <InlineNotification
          kind="warning"
          message={t(`coordinador.staff.errores.${state.errorStaff}`)}
        />
      ) : null}
      {solapes.length > 0 ? (
        <InlineNotification
          kind="warning"
          message={`${t('coordinador.staff.solapamientos')}\n${solapes.join('\n')}`}
          testID="staff-solapamientos"
        />
      ) : null}
      {(['entrenador', 'ayudante'] as const).map((rol) => (
        <Card
          key={rol}
          title={t(
            rol === 'entrenador' ? 'coordinador.staff.entrenadores' : 'coordinador.staff.ayudantes',
          )}
          testID={`card-${rol}`}
        >
          {state.candidatos[rol].length === 0 ? (
            <EmptyState icon="person-outline" title={t('coordinador.staff.sinCandidatos')} />
          ) : null}
          {state.candidatos[rol].map((p) => {
            const lista = rol === 'entrenador' ? staff.entrenadores_uids : staff.ayudantes_uids;
            const asignado = lista.includes(p.uid);
            const principal = staff.entrenador_principal_uid === p.uid;
            return (
              <ListRow
                key={p.uid}
                testID={`staff-${rol}-${p.uid}`}
                title={state.nombre(p.uid)}
                subtitle={principal ? t('coordinador.staff.principal') : undefined}
                trailing={
                  <View style={styles.trailing}>
                    {rol === 'entrenador' && asignado && !principal ? (
                      <Button
                        testID={`btn-principal-${p.uid}`}
                        variant="text"
                        label={t('coordinador.staff.hacerPrincipal')}
                        onPress={() => actions.principal(p.uid)}
                      />
                    ) : null}
                    <Button
                      testID={`btn-${asignado ? 'quitar' : 'asignar'}-${rol}-${p.uid}`}
                      variant="text"
                      icon={asignado ? 'remove-circle-outline' : 'add-circle-outline'}
                      label={t(
                        asignado
                          ? 'coordinador.asignacion.quitar'
                          : 'coordinador.asignacion.anadir',
                      )}
                      onPress={() => actions.alternar(rol, p.uid)}
                    />
                  </View>
                }
              />
            );
          })}
        </Card>
      ))}
      <ConfirmModal
        testID="modal-guardar-staff"
        visible={state.confirmar}
        title={t('coordinador.asignacion.guardar')}
        body={
          solapes.length > 0
            ? `${t('coordinador.staff.confirmar')}\n\n${t('coordinador.staff.solapamientos')}\n${solapes.join('\n')}`
            : t('coordinador.staff.confirmar')
        }
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void actions.guardar()}
        onCancel={actions.cancelarGuardar}
        loading={state.submitting}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.xs },
  trailing: { alignItems: 'flex-end' },
});
