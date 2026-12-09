import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { cambioReciente } from '../../domain/eventos/calendario';
import type { ResumenConflictos } from '../../domain/eventos/conflictos';
import { estaEnCurso, type EventoCalendario } from '../../domain/eventos/evento';
import { formatDateTime, formatTime, useI18n } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import { DIAS_SEMANA, type DiaSemana } from '../../domain/eventos/repeticion';
import type { AlcanceSerie } from '../../domain/eventos/serie';
import type { Recurso } from '../../models';
import {
  AppText,
  CheckboxRow,
  ConfirmModal,
  Icon,
  SelectList,
  StatusChip,
  TextField,
  type ChipTone,
  type IconName,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing, touchTarget } from '../../ui/tokens';

/** Piezas de la vista de eventos (§8.3): tarjeta, textos y modales de conflictos y cancelación. */

export const ICONO_TIPO: Record<EventoCalendario['tipo'], IconName> = {
  entrenamiento: 'fitness-outline',
  partido: 'football-outline',
};

/** «Táctica», «Entrenamiento» (sin título) o «vs CD Rival». */
export function useTextosEvento() {
  const { t, language } = useI18n();
  return {
    titulo: (e: Pick<EventoCalendario, 'tipo' | 'titulo'>) =>
      e.tipo === 'partido'
        ? t('eventos.contraRival', { rival: e.titulo })
        : e.titulo || t('eventos.sinTitulo'),
    horario: (e: Pick<EventoCalendario, 'inicio' | 'fin'>) =>
      t('eventos.horario', {
        inicio: formatTime(language, e.inicio),
        fin: formatTime(language, e.fin),
      }),
    cuando: (e: Pick<EventoCalendario, 'inicio'>) => formatDateTime(language, e.inicio),
  };
}

const TONO_ESTADO: Partial<Record<EventoCalendario['estado'], ChipTone>> = {
  cancelado: 'error',
  finalizado: 'neutral',
  en_curso: 'success',
  descanso: 'success',
  entre_partes: 'success',
};

/** Chips de estado: «En curso», «Cancelado», «Finalizado» y «Cambio de última hora». */
export function EstadoEvento({
  evento,
  hoy,
  testID,
}: {
  evento: EventoCalendario;
  hoy: Date;
  testID?: string;
}) {
  const { t } = useI18n();
  const tono = TONO_ESTADO[evento.estado];
  return (
    <View style={styles.chips}>
      {estaEnCurso(evento) ? (
        <StatusChip
          label={t('eventos.enCurso')}
          tone="success"
          testID={testID && `${testID}-en-curso`}
        />
      ) : tono ? (
        <StatusChip
          label={t(`eventos.estados.${evento.estado}`)}
          tone={tono}
          testID={testID && `${testID}-estado`}
        />
      ) : null}
      {cambioReciente(evento, hoy) && evento.estado !== 'cancelado' ? (
        <StatusChip
          label={t('eventos.cambioUltimaHora')}
          tone="warning"
          testID={testID && `${testID}-cambio`}
        />
      ) : null}
    </View>
  );
}

export function EventoCard({
  evento,
  equipo,
  hoy,
  onPress,
  extra,
  testID,
}: {
  evento: EventoCalendario;
  /** Nombre del equipo (se muestra si el usuario ve varios). */
  equipo?: string;
  hoy: Date;
  onPress: () => void;
  /** Contenido adicional bajo el estado (p. ej. la respuesta del jugador, §8.3). */
  extra?: ReactNode;
  testID?: string;
}) {
  const { t } = useI18n();
  const { palette } = useTheme();
  const textos = useTextosEvento();
  const cancelado = evento.estado === 'cancelado';
  const tipo = t(`eventos.tipos.${evento.tipo}`);
  const titulo = textos.titulo(evento);
  const detalle = [textos.horario(evento), evento.lugar].join(' · ');
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[
        tipo,
        titulo,
        detalle,
        equipo,
        cancelado ? t('eventos.estados.cancelado') : null,
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={[styles.card, { borderColor: palette.border, backgroundColor: palette.surface }]}
    >
      <View
        style={[
          styles.icono,
          { backgroundColor: evento.tipo === 'partido' ? palette.successBg : palette.infoBg },
        ]}
      >
        <Icon
          name={ICONO_TIPO[evento.tipo]}
          size={22}
          color={evento.tipo === 'partido' ? palette.success : palette.link}
        />
      </View>
      <View style={styles.texto}>
        <AppText variant="caption" tone="muted">
          {equipo ? `${tipo} · ${equipo}` : tipo}
        </AppText>
        <AppText variant="label" style={cancelado ? styles.tachado : undefined}>
          {titulo}
        </AppText>
        <AppText variant="caption" tone="muted">
          {detalle}
        </AppText>
        <EstadoEvento evento={evento} hoy={hoy} testID={testID} />
        {extra}
      </View>
      <Icon name="chevron-forward" size={18} color={palette.textMuted} />
    </Pressable>
  );
}

/** Modal «Guardar de todos modos / Revisar» con los conflictos agrupados (§8.3, §9.4). */
export function ConflictosModal({
  visible,
  resumen,
  nombre,
  onGuardar,
  onRevisar,
  loading,
}: {
  visible: boolean;
  resumen: ResumenConflictos | null;
  nombre: {
    equipo: (uid: string) => string;
    recurso: (uid: string) => string;
    persona: (uid: string) => string;
  };
  onGuardar: () => void;
  onRevisar: () => void;
  loading?: boolean;
}) {
  const { t, language } = useI18n();
  const total = resumen?.total ?? 0;
  const lista = (uids: readonly string[], f: (u: string) => string) => uids.map(f).join(', ');
  return (
    <ConfirmModal
      testID="modal-conflictos"
      visible={visible}
      title={t('eventos.conflictos.titulo')}
      body={t('eventos.conflictos.cuerpo', { count: total })}
      confirmLabel={t('eventos.conflictos.guardarIgualmente')}
      cancelLabel={t('eventos.conflictos.revisar')}
      onConfirm={onGuardar}
      onCancel={onRevisar}
      loading={loading}
    >
      <View style={styles.conflictos} testID="lista-conflictos">
        {resumen?.grupos.map((g) => (
          <View
            key={`${g.con.tipo}_${g.con.uid}`}
            style={styles.grupo}
            testID={`conflicto-${g.con.uid}`}
          >
            <AppText variant="label">
              {t('eventos.conflictos.conEvento', {
                tipo: t(`eventos.tipos.${g.con.tipo}`),
                equipo: nombre.equipo(g.con.equipo_uid),
                fecha: formatDateTime(language, g.con.inicio),
              })}
            </AppText>
            {g.recursos.length > 0 ? (
              <AppText variant="caption">
                {t('eventos.conflictos.recursos', { nombres: lista(g.recursos, nombre.recurso) })}
              </AppText>
            ) : null}
            {g.staff.length > 0 ? (
              <AppText variant="caption">
                {t('eventos.conflictos.staff', { nombres: lista(g.staff, nombre.persona) })}
              </AppText>
            ) : null}
            {g.jugadores.length > 0 ? (
              <AppText variant="caption">
                {t('eventos.conflictos.jugadores', { count: g.jugadores.length })}
              </AppText>
            ) : null}
          </View>
        ))}
        {resumen && resumen.lesionados.length > 0 ? (
          <AppText variant="caption">
            {t('eventos.conflictos.lesionados', {
              nombres: lista(resumen.lesionados, nombre.persona),
            })}
          </AppText>
        ) : null}
        {resumen && resumen.sancionados.length > 0 ? (
          <AppText variant="caption">
            {t('eventos.conflictos.sancionados', {
              nombres: lista(
                resumen.sancionados.map((s) => s.jugador_uid),
                nombre.persona,
              ),
            })}
          </AppText>
        ) : null}
      </View>
    </ConfirmModal>
  );
}

/** Modal de cancelación con motivo obligatorio. */
/** Elegir si un cambio va solo a este entrenamiento o también a los siguientes de su serie. */
export interface SerieElegible {
  /** Este y los siguientes programados de la serie. */
  total: number;
  alcance: AlcanceSerie;
  onAlcance: (alcance: AlcanceSerie) => void;
}

export function AlcanceSerieSelector({
  serie,
  titulo,
  ayuda,
}: {
  serie: SerieElegible;
  titulo: TranslationKey;
  ayuda?: TranslationKey;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.alcance}>
      <AppText variant="caption" tone="muted">
        {t(titulo)}
      </AppText>
      <SelectList
        testID="alcance-serie"
        options={[
          { value: 'este', label: t('eventos.serie.este') },
          { value: 'siguientes', label: t('eventos.serie.siguientes', { count: serie.total }) },
        ]}
        selected={serie.alcance}
        onSelect={serie.onAlcance}
      />
      {ayuda && serie.alcance === 'siguientes' ? (
        <AppText variant="caption" tone="muted" testID="alcance-serie-ayuda">
          {t(ayuda)}
        </AppText>
      ) : null}
    </View>
  );
}

export function CancelarEventoModal({
  visible,
  motivo,
  onMotivo,
  error,
  onConfirmar,
  onCerrar,
  loading,
  serie,
}: {
  visible: boolean;
  motivo: string;
  onMotivo: (texto: string) => void;
  error: TranslationKey | null;
  onConfirmar: () => void;
  onCerrar: () => void;
  loading?: boolean;
  /** Entrenamiento de una serie: cancelar solo este o también los siguientes (BL-11). */
  serie?: SerieElegible | null;
}) {
  const { t } = useI18n();
  return (
    <ConfirmModal
      testID="modal-cancelar-evento"
      visible={visible}
      title={t('eventos.detalle.cancelar')}
      body={t('eventos.detalle.cancelarCuerpo')}
      confirmLabel={t('eventos.detalle.cancelar')}
      cancelLabel={t('eventos.detalle.volver')}
      onConfirm={onConfirmar}
      onCancel={onCerrar}
      loading={loading}
      destructive
    >
      {serie ? <AlcanceSerieSelector serie={serie} titulo="eventos.serie.cancelarQue" /> : null}
      <TextField
        testID="input-motivo-cancelacion"
        label={t('eventos.detalle.motivo')}
        value={motivo}
        onChangeText={onMotivo}
        error={error ? t(error) : undefined}
        maxLength={500}
      />
    </ConfirmModal>
  );
}

const styles = StyleSheet.create({
  alcance: { gap: spacing.xs },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
    minHeight: touchTarget.field,
  },
  icono: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texto: { flex: 1, gap: 2 },
  tachado: { textDecorationLine: 'line-through' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 2 },
  conflictos: { gap: spacing.xs },
  grupo: { gap: 2 },
});

/** Textos comunes de los `SelectField`. */
export function useSelectTexts() {
  const { t } = useI18n();
  return {
    searchPlaceholder: t('coordinador.buscar'),
    clearLabel: t('coordinador.limpiar'),
    closeLabel: t('common.close'),
    emptyLabel: t('coordinador.sinResultados'),
  };
}

/** Días de la semana de la repetición (botones conmutables, lunes primero). */
export function DiasSemanaPicker({
  label,
  seleccionados,
  onAlternar,
  error,
  testID,
}: {
  label: string;
  seleccionados: readonly DiaSemana[];
  onAlternar: (dia: DiaSemana) => void;
  error?: string;
  testID?: string;
}) {
  const { t } = useI18n();
  const { palette } = useTheme();
  return (
    <View style={pickerStyles.diasBloque} testID={testID}>
      <AppText variant="label">{label}</AppText>
      <View style={pickerStyles.dias}>
        {DIAS_SEMANA.map((d) => {
          const activo = seleccionados.includes(d);
          return (
            <Pressable
              key={d}
              testID={testID ? `${testID}-${d}` : undefined}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: activo }}
              accessibilityLabel={t(`eventos.diasSemana.${d}`)}
              onPress={() => onAlternar(d)}
              style={[
                pickerStyles.dia,
                {
                  borderColor: activo ? palette.primary : palette.control,
                  backgroundColor: activo ? palette.primary : palette.surface,
                },
              ]}
            >
              <AppText
                variant="caption"
                style={{ color: activo ? palette.onPrimary : palette.text }}
              >
                {t(`eventos.diasSemana.${d}`)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <AppText variant="caption" tone="error" testID={testID ? `${testID}-error` : undefined}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

/** Recursos del evento: una casilla por recurso activo. */
export function RecursosPicker({
  label,
  recursos,
  seleccionados,
  onAlternar,
  error,
}: {
  label: string;
  recursos: readonly Pick<Recurso, 'uid' | 'nombre' | 'tipo'>[];
  seleccionados: readonly string[];
  onAlternar: (uid: string) => void;
  error?: string;
}) {
  const { t } = useI18n();
  if (recursos.length === 0) return null;
  return (
    <View style={pickerStyles.diasBloque} testID="recursos-picker">
      <AppText variant="label">{label}</AppText>
      {recursos.map((r) => (
        <CheckboxRow
          key={r.uid}
          testID={`recurso-${r.uid}`}
          label={`${r.nombre} · ${t(`coordinador.recursos.tipos.${r.tipo}`)}`}
          checked={seleccionados.includes(r.uid)}
          onToggle={() => onAlternar(r.uid)}
        />
      ))}
      {error ? (
        <AppText variant="caption" tone="error">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const pickerStyles = StyleSheet.create({
  diasBloque: { gap: 6 },
  dias: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  dia: {
    minWidth: touchTarget.min,
    minHeight: touchTarget.min,
    borderWidth: 1,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
});
