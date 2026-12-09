import { Pressable, StyleSheet, View } from 'react-native';

import { TIPOS_DOCUMENTO, type EstadoDocumentosJugador } from '../../domain/documentos/documentos';
import { formatDate, formatDecimal, useI18n } from '../../i18n';
import {
  AppText,
  Avatar,
  Button,
  Card,
  ConfirmModal,
  DateField,
  EmptyState,
  FilterChips,
  Icon,
  InlineNotification,
  LoadingState,
  Screen,
  StatusChip,
  TextField,
  type ChipTone,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing, touchTarget } from '../../ui/tokens';
import type { DocumentosScreenProps } from './navigation';
import {
  useDocumentoFormViewModel,
  useDocumentosEquipoViewModel,
  useDocumentosViewModel,
  type DocumentoFila,
} from './useDocumentosViewModels';

const TONO_CADUCIDAD: Record<DocumentoFila['caducidad']['estado'], ChipTone> = {
  sin_caducidad: 'neutral',
  vigente: 'success',
  caduca_pronto: 'warning',
  caducado: 'error',
};

const TONO_JUGADOR: Record<EstadoDocumentosJugador, ChipTone> = {
  sin_documentos: 'neutral',
  al_dia: 'success',
  caduca_pronto: 'warning',
  caducado: 'error',
};

/** Texto de la caducidad: «Caduca en 12 días», «Caducado el 3 mar 2026»… */
function useTextoCaducidad() {
  const { t, language } = useI18n();
  return ({ documento, caducidad }: DocumentoFila): string => {
    const fecha = documento.caduca_en ? formatDate(language, documento.caduca_en) : '';
    switch (caducidad.estado) {
      case 'sin_caducidad':
        return t('documentos.caducidad.sin_caducidad');
      case 'vigente':
        return t('documentos.caducidad.vigente', { fecha });
      case 'caduca_pronto':
        return caducidad.dias === 0
          ? t('documentos.caducidad.hoy')
          : t('documentos.caducidad.caduca_pronto', { count: caducidad.dias });
      case 'caducado':
        return t('documentos.caducidad.caducado', { fecha });
    }
  };
}

function DocumentoTarjeta({
  fila,
  destacado,
  abriendo,
  gestionar,
  onVer,
  onDescargar,
  onEditar,
  onEliminar,
}: {
  fila: DocumentoFila;
  destacado: boolean;
  abriendo: 'ver' | 'descargar' | null;
  gestionar: boolean;
  onVer: () => void;
  onDescargar: () => void;
  onEditar: () => void;
  onEliminar: () => void;
}) {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const textoCaducidad = useTextoCaducidad();
  const d = fila.documento;
  const caducidad = textoCaducidad(fila);
  return (
    <View
      testID={`documento-${d.uid}`}
      style={[
        styles.tarjeta,
        { borderColor: destacado ? palette.primary : palette.border },
        destacado ? { backgroundColor: palette.infoBg } : null,
      ]}
    >
      <View style={styles.cabecera}>
        <Icon
          name={fila.formato === 'pdf' ? 'document-text-outline' : 'image-outline'}
          size={28}
          color={palette.link}
          accessibilityLabel={t(`documentos.formato.${fila.formato}`)}
        />
        <View style={styles.flex}>
          <AppText variant="label">{d.nombre}</AppText>
          <AppText variant="caption" tone="muted">
            {[
              t(`documentos.tipos.${d.tipo}`),
              t('documentos.fecha', { fecha: formatDate(language, d.fecha_documento) }),
              t(`documentos.tamano.${fila.tamano.unidad}`, {
                valor: formatDecimal(language, fila.tamano.valor),
              }),
            ].join(' · ')}
          </AppText>
        </View>
      </View>
      <View style={styles.chips}>
        <StatusChip
          label={caducidad}
          tone={TONO_CADUCIDAD[fila.caducidad.estado]}
          testID={`documento-${d.uid}-caducidad`}
        />
      </View>
      <View style={styles.acciones}>
        <Button
          testID={`btn-ver-${d.uid}`}
          variant="secondary"
          icon="eye-outline"
          label={
            abriendo === 'ver' ? t('documentos.acciones.abriendo') : t('documentos.acciones.ver')
          }
          accessibilityHint={t('documentos.acciones.verA11y', { nombre: d.nombre })}
          onPress={onVer}
          loading={abriendo === 'ver'}
          disabled={abriendo !== null}
        />
        <Button
          testID={`btn-descargar-${d.uid}`}
          variant="secondary"
          icon="download-outline"
          label={t('documentos.acciones.descargar')}
          accessibilityHint={t('documentos.acciones.descargarA11y', { nombre: d.nombre })}
          onPress={onDescargar}
          loading={abriendo === 'descargar'}
          disabled={abriendo !== null}
        />
        {gestionar ? (
          <>
            <Button
              testID={`btn-editar-${d.uid}`}
              variant="text"
              icon="create-outline"
              label={t('documentos.acciones.editar')}
              accessibilityHint={t('documentos.acciones.editarA11y', { nombre: d.nombre })}
              onPress={onEditar}
            />
            <Button
              testID={`btn-eliminar-${d.uid}`}
              variant="text"
              icon="trash-outline"
              label={t('documentos.acciones.eliminar')}
              accessibilityHint={t('documentos.acciones.eliminarA11y', { nombre: d.nombre })}
              onPress={onEliminar}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

/** Documentos de un jugador: «Mis documentos», los del tutelado o los de un jugador (§8.10). */
export function DocumentosScreen({ route }: DocumentosScreenProps<'Documentos'>) {
  const { t } = useI18n();
  const { state, actions } = useDocumentosViewModel(route.params);
  return (
    <Screen testID="screen-documentos" edges={['left', 'right']}>
      {state.mostrarJugador && state.jugador ? (
        <AppText variant="caption" tone="muted" testID="documentos-jugador">
          {state.jugador}
        </AppText>
      ) : null}
      <AppText variant="title" accessibilityRole="header">
        {t('documentos.titulo')}
      </AppText>
      <AppText variant="caption" tone="muted">
        {t('documentos.privados')}
      </AppText>
      {state.tutelados.length > 0 ? (
        <FilterChips
          testID="documentos-tutelado"
          label={t('documentos.tutelado')}
          options={state.tutelados}
          selected={state.jugadorUid}
          onSelect={actions.elegirTutelado}
        />
      ) : null}
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="documentos-error" />
      ) : null}
      {state.puedeSubir ? (
        <Button
          testID="btn-subir-documento"
          icon="cloud-upload-outline"
          label={t('documentos.subir')}
          onPress={actions.subir}
        />
      ) : null}
      {!state.jugadorUid && !state.cargando ? (
        <EmptyState
          icon="person-outline"
          title={t('documentos.sinJugador')}
          testID="documentos-sin-jugador"
        />
      ) : state.cargando ? (
        <LoadingState label={t('common.loading')} />
      ) : state.lista.length === 0 ? (
        <EmptyState
          icon="folder-open-outline"
          title={t('documentos.vacio')}
          body={state.puedeSubir ? t('documentos.vacioSubir') : undefined}
          testID="documentos-vacio"
        />
      ) : (
        <View style={styles.lista}>
          {state.lista.map((fila) => (
            <DocumentoTarjeta
              key={fila.documento.uid}
              fila={fila}
              destacado={state.destacado === fila.documento.uid}
              abriendo={state.abriendo?.uid === fila.documento.uid ? state.abriendo.modo : null}
              gestionar={state.puedeGestionar}
              onVer={() => void actions.ver(fila.documento)}
              onDescargar={() => void actions.descargar(fila.documento)}
              onEditar={() => actions.editar(fila.documento)}
              onEliminar={() => actions.pedirEliminar(fila.documento)}
            />
          ))}
        </View>
      )}
      <ConfirmModal
        testID="modal-eliminar-documento"
        visible={state.aEliminar !== null}
        title={t('documentos.eliminar.titulo')}
        body={t('documentos.eliminar.cuerpo', {
          nombre: state.aEliminar?.nombre ?? '',
          jugador: state.jugador,
        })}
        confirmLabel={t('documentos.acciones.eliminar')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void actions.confirmarEliminar()}
        onCancel={actions.cancelarEliminar}
        destructive
        loading={state.submitting}
      />
    </Screen>
  );
}

/** Subir un documento o editar sus datos (§8.10). */
export function DocumentoFormScreen({ route }: DocumentosScreenProps<'DocumentoForm'>) {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useDocumentoFormViewModel(route.params);
  const err = (k: keyof typeof state.errores) => {
    const key = state.errores[k];
    return key ? t(key) : undefined;
  };
  const testID = 'screen-documento-form';
  if (state.cargando) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }
  if (state.sinPermiso || state.noEncontrado) {
    return (
      <Screen testID={testID} edges={['left', 'right']}>
        <EmptyState
          icon="alert-circle-outline"
          title={t(
            state.noEncontrado
              ? 'documentos.errores.noEncontrado'
              : 'documentos.errores.sinPermiso',
          )}
          testID="documento-form-bloqueado"
        />
      </Screen>
    );
  }
  const f = state.form;
  return (
    <Screen
      testID={testID}
      edges={['left', 'right']}
      footer={
        <Button
          testID="btn-guardar-documento"
          label={state.nuevo ? t('documentos.subir') : t('common.save')}
          onPress={() => void actions.guardar()}
          loading={state.submitting}
          disabled={state.eligiendo}
          size="field"
        />
      }
    >
      <AppText variant="caption" tone="muted">
        {state.jugador}
      </AppText>
      <AppText variant="title" accessibilityRole="header">
        {t(state.nuevo ? 'documentos.form.tituloNuevo' : 'documentos.form.tituloEditar')}
      </AppText>
      {state.error ? (
        <InlineNotification kind="error" message={t(state.error)} testID="form-error" />
      ) : null}
      {state.nuevo ? (
        <Card title={t('documentos.form.fichero')} testID="documento-fichero">
          {state.fichero ? (
            <View style={styles.cabecera}>
              <Icon name="attach-outline" size={22} color={palette.link} />
              <AppText style={styles.flex} testID="documento-fichero-elegido">
                {t('documentos.form.ficheroElegido', {
                  nombre: state.fichero.nombre,
                  tamano: t(`documentos.tamano.${state.fichero.tamano.unidad}`, {
                    valor: formatDecimal(language, state.fichero.tamano.valor),
                  }),
                })}
              </AppText>
            </View>
          ) : (
            <AppText tone="muted">{t('documentos.form.ficheroAyuda')}</AppText>
          )}
          <View style={styles.origenes}>
            <Button
              testID="btn-origen-camara"
              variant="secondary"
              icon="camera-outline"
              label={t('documentos.form.camara')}
              onPress={() => void actions.elegir('camara')}
              disabled={state.eligiendo || state.submitting}
            />
            <Button
              testID="btn-origen-galeria"
              variant="secondary"
              icon="images-outline"
              label={t('documentos.form.galeria')}
              onPress={() => void actions.elegir('galeria')}
              disabled={state.eligiendo || state.submitting}
            />
            <Button
              testID="btn-origen-pdf"
              variant="secondary"
              icon="document-outline"
              label={t('documentos.form.pdf')}
              onPress={() => void actions.elegir('pdf')}
              disabled={state.eligiendo || state.submitting}
            />
          </View>
          {err('fichero') ? (
            <AppText tone="error" testID="documento-error-fichero">
              {err('fichero')}
            </AppText>
          ) : null}
        </Card>
      ) : null}
      <FilterChips
        testID="documento-tipo"
        label={t('documentos.form.tipo')}
        options={TIPOS_DOCUMENTO.map((x) => ({ value: x, label: t(`documentos.tipos.${x}`) }))}
        selected={f.tipo}
        onSelect={(v) => v && actions.set('tipo', v)}
      />
      <TextField
        testID="input-nombre-documento"
        label={t('documentos.form.nombre')}
        value={f.nombre}
        onChangeText={(v) => actions.set('nombre', v)}
        error={err('nombre')}
        maxLength={200}
      />
      <DateField
        testID="input-fecha-documento"
        label={t('documentos.form.fecha')}
        value={f.fecha_documento}
        onChange={(d) => actions.set('fecha_documento', d)}
        placeholder="—"
        doneLabel={t('common.confirm')}
        language={language}
        maximumDate={state.hoy}
        error={err('fecha_documento')}
      />
      <DateField
        testID="input-caducidad-documento"
        label={t('documentos.form.caducidadOpcional')}
        value={f.caduca_en}
        onChange={(d) => actions.set('caduca_en', d)}
        placeholder="—"
        doneLabel={t('common.confirm')}
        language={language}
        minimumDate={f.fecha_documento ?? undefined}
        error={err('caduca_en')}
      />
      {f.caduca_en ? (
        <Button
          testID="btn-quitar-caducidad"
          variant="text"
          icon="close-circle-outline"
          label={t('documentos.form.quitarCaducidad')}
          onPress={actions.quitarCaducidad}
        />
      ) : null}
      <AppText variant="caption" tone="muted">
        {t('documentos.form.ayudaCaducidad')}
      </AppText>
    </Screen>
  );
}

/** Jugadores con el estado de sus documentos: entrenador (equipo activo) y coordinador. */
export function DocumentosEquipoScreen() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const { state, actions } = useDocumentosEquipoViewModel();
  return (
    <Screen testID="screen-documentos-equipo" edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t(state.coordinador ? 'documentos.equipo.tituloClub' : 'documentos.equipo.titulo')}
      </AppText>
      {state.equipo ? <AppText tone="muted">{state.equipo}</AppText> : null}
      <FilterChips
        testID="documentos-filtro"
        label={t('documentos.equipo.filtro')}
        options={[
          { value: 'todos', label: t('documentos.equipo.todos') },
          { value: 'atencion', label: t('documentos.equipo.atencion') },
        ]}
        selected={state.filtro}
        onSelect={actions.setFiltro}
      />
      {state.equiposOpciones.length > 0 ? (
        <FilterChips
          testID="documentos-equipo-filtro"
          label={t('eventos.calendario.filtroEquipo')}
          options={state.equiposOpciones}
          selected={state.equipoFiltro}
          onSelect={actions.setEquipoFiltro}
        />
      ) : null}
      {state.sinEquipo ? (
        <EmptyState
          icon="people-outline"
          title={t('documentos.equipo.sinEquipo')}
          testID="documentos-sin-equipo"
        />
      ) : state.cargando ? (
        <LoadingState label={t('common.loading')} />
      ) : state.filas.length === 0 ? (
        <EmptyState
          icon={state.filtro === 'atencion' ? 'checkmark-circle-outline' : 'people-outline'}
          title={t(
            state.filtro === 'atencion'
              ? 'documentos.equipo.vacioAtencion'
              : 'documentos.equipo.vacio',
          )}
          testID="documentos-equipo-vacio"
        />
      ) : (
        <Card>
          {state.filas.map((j) => (
            <Pressable
              key={j.uid}
              testID={`documentos-jugador-${j.uid}`}
              accessibilityRole="button"
              accessibilityLabel={[
                j.nombre,
                t('documentos.equipo.documentos', { count: j.total }),
                t(`documentos.estadoJugador.${j.estado}`),
              ].join(', ')}
              onPress={() => actions.abrir(j.uid)}
              style={[styles.fila, { borderBottomColor: palette.border }]}
            >
              <Avatar uri={j.fotoUrl} name={j.nombre} size={40} accessibilityLabel={j.nombre} />
              <View style={styles.flex}>
                <AppText variant="label">{j.nombre}</AppText>
                <AppText variant="caption" tone="muted">
                  {[
                    state.coordinador
                      ? (j.equipo ?? t('documentos.equipo.sinEquipoJugador'))
                      : null,
                    t('documentos.equipo.documentos', { count: j.total }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
              </View>
              <StatusChip
                label={t(`documentos.estadoJugador.${j.estado}`)}
                tone={TONO_JUGADOR[j.estado]}
                testID={`documentos-jugador-${j.uid}-estado`}
              />
              <Icon name="chevron-forward" size={18} color={palette.textMuted} />
            </Pressable>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lista: { gap: spacing.sm },
  tarjeta: {
    gap: spacing.xs,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  acciones: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  origenes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.field,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
