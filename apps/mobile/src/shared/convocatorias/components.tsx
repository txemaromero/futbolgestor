import { Pressable, StyleSheet, View } from 'react-native';

import type { IndicadoresJugador } from '../../domain/convocatorias/convocatoria';
import { useI18n } from '../../i18n';
import type { Convocatoria, EstadoRespuesta, Persona } from '../../models';
import { AppText, Avatar, Icon, StatusChip, type ChipTone } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { radius, spacing, touchTarget } from '../../ui/tokens';
import { useRespuesta } from './useConvocatoriaDatos';

/** Piezas de las pantallas de convocatorias (§8.4). Nunca se usa solo el color (§10). */

/** «vs CD Rival» o el título del entrenamiento. */
export function useTituloConvocatoria() {
  const { t } = useI18n();
  return (conv: Pick<Convocatoria, 'evento_tipo' | 'titulo'>) =>
    conv.evento_tipo === 'partido' ? t('eventos.contraRival', { rival: conv.titulo }) : conv.titulo;
}

/** 🔴 lesión activa, 🟡 sanción vigente, ⚪ rechazó o justificó en el evento anterior. */
export function Indicadores({
  indicadores,
  testID,
}: {
  indicadores: IndicadoresJugador | undefined;
  testID?: string;
}) {
  const { t } = useI18n();
  if (!indicadores) return null;
  const { lesion, sancion, ausenteAnterior } = indicadores;
  if (!lesion && sancion === 0 && !ausenteAnterior) return null;
  return (
    <View style={styles.chips}>
      {lesion ? (
        <StatusChip
          label={`● ${t('convocatorias.indicadores.lesion')}`}
          tone="error"
          testID={testID && `${testID}-lesion`}
        />
      ) : null}
      {sancion > 0 ? (
        <StatusChip
          label={`● ${t('convocatorias.indicadores.sancion', { count: sancion })}`}
          tone="warning"
          testID={testID && `${testID}-sancion`}
        />
      ) : null}
      {ausenteAnterior ? (
        <StatusChip
          label={`○ ${t('convocatorias.indicadores.ausenteAnterior')}`}
          tone="neutral"
          testID={testID && `${testID}-anterior`}
        />
      ) : null}
    </View>
  );
}

/** Dorsal y posición habitual: «Dorsal 7 · Portero». */
export function useDetalleJugador() {
  const { t } = useI18n();
  return (persona: Persona | null) =>
    [
      persona?.numero_camiseta !== undefined && persona?.numero_camiseta !== null
        ? t('convocatorias.form.dorsal', { numero: persona.numero_camiseta })
        : null,
      persona?.posicion_habitual ? t(`coordinador.posiciones.${persona.posicion_habitual}`) : null,
    ]
      .filter(Boolean)
      .join(' · ');
}

/** Fila de jugador con casilla (convocar), foto, dorsal, posición e indicadores. */
export function JugadorConvocable({
  nombre,
  persona,
  seleccionado,
  onToggle,
  indicadores,
  disabled,
  testID,
}: {
  nombre: string;
  persona: Persona | null;
  seleccionado: boolean;
  onToggle: () => void;
  indicadores?: IndicadoresJugador;
  disabled?: boolean;
  testID: string;
}) {
  const { palette } = useTheme();
  const detalle = useDetalleJugador()(persona);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: seleccionado, disabled }}
      accessibilityLabel={[nombre, detalle].filter(Boolean).join(', ')}
      onPress={onToggle}
      disabled={disabled}
      style={[styles.fila, { borderBottomColor: palette.border }]}
    >
      <Avatar uri={persona?.foto_url} name={nombre} size={40} accessibilityLabel={nombre} />
      <View style={styles.texto}>
        <AppText variant="label">{nombre}</AppText>
        {detalle ? (
          <AppText variant="caption" tone="muted">
            {detalle}
          </AppText>
        ) : null}
        <Indicadores indicadores={indicadores} testID={testID} />
      </View>
      <Icon
        name={seleccionado ? 'checkbox' : 'square-outline'}
        size={28}
        color={seleccionado ? palette.primary : palette.textMuted}
      />
    </Pressable>
  );
}

const TONO_RESPUESTA: Record<EstadoRespuesta, ChipTone> = {
  pendiente: 'neutral',
  confirmada: 'success',
  rechazada: 'error',
};

/** «Va», «No va» o «Pendiente de respuesta». */
export function RespuestaChip({
  estado,
  prefijo,
  testID,
}: {
  estado: EstadoRespuesta;
  prefijo?: string;
  testID?: string;
}) {
  const { t } = useI18n();
  const texto = t(`convocatorias.respuesta.estado.${estado}`);
  return (
    <StatusChip
      label={prefijo ? `${prefijo}: ${texto}` : texto}
      tone={TONO_RESPUESTA[estado]}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.field,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  texto: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 2 },
  bloque: { borderRadius: radius.md },
});

/** Chip con la respuesta de un jugador propio a la convocatoria de un evento (calendario). */
export function RespuestaEventoChip({
  convId,
  jugadorUid,
  prefijo,
}: {
  convId: string;
  jugadorUid: string;
  prefijo?: string;
}) {
  const respuesta = useRespuesta(convId, jugadorUid);
  if (!respuesta) return null;
  return (
    <RespuestaChip
      estado={respuesta.estado}
      prefijo={prefijo}
      testID={`chip-respuesta-${convId}-${jugadorUid}`}
    />
  );
}
