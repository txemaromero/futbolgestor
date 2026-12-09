import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { esCodigoZona, MAX_ZONA, OTRA_ZONA, ZONAS } from '../../domain/salud/zonas';
import { useI18n } from '../../i18n';
import { AppText, SelectField, TextField } from '../../ui/components';
import { spacing } from '../../ui/tokens';
import { useSelectTexts } from '../calendario/components';

/**
 * Texto de una zona guardada (BL-15, ADR-0082): el nombre de la zona si es de la lista; si no
 * («Otra zona» o lo escrito antes de la lista), el texto tal cual.
 */
export function useTextoZona() {
  const { t } = useI18n();
  return useCallback(
    (valor: string | null | undefined): string =>
      esCodigoZona(valor) ? t(`salud.zonas.${valor}`) : (valor ?? '').trim(),
    [t],
  );
}

/**
 * Zona del cuerpo: lista con buscador, agrupada por región, y «Otra zona» con un campo para
 * escribirla. Sin editar, solo se lee.
 */
export function ZonaField({
  label,
  zona,
  otra,
  onZona,
  onOtra,
  error,
  errorOtra,
  opcional,
  soloLectura,
  testID,
}: {
  label: string;
  /** Código de la zona, `OTRA_ZONA` o vacío. */
  zona: string;
  otra: string;
  onZona: (zona: string) => void;
  onOtra: (texto: string) => void;
  error?: string;
  errorOtra?: string;
  /** Se puede dejar sin zona (una enfermedad). */
  opcional?: boolean;
  soloLectura?: boolean;
  testID: string;
}) {
  const { t } = useI18n();
  const select = useSelectTexts();
  const textoZona = useTextoZona();
  const items = useMemo(
    () => [
      ...ZONAS.map((z) => ({
        value: z.codigo,
        label: t(`salud.zonas.${z.codigo}`),
        sublabel: t(`salud.regiones.${z.region}`),
      })),
      { value: OTRA_ZONA, label: t('salud.zonas.otra') },
    ],
    [t],
  );

  if (soloLectura) {
    return (
      <View style={styles.lectura} testID={testID}>
        <AppText variant="label">{label}</AppText>
        <AppText>{textoZona(zona === OTRA_ZONA ? otra : zona) || '—'}</AppText>
      </View>
    );
  }
  return (
    <>
      <SelectField
        testID={testID}
        label={label}
        value={zona || null}
        items={items}
        onChange={(v) => onZona(v ?? '')}
        placeholder={t('salud.form.elegirZona')}
        noneLabel={opcional ? t('salud.form.sinZona') : undefined}
        error={error}
        {...select}
      />
      {zona === OTRA_ZONA ? (
        <TextField
          testID={`${testID}-otra`}
          label={t('salud.form.zonaOtra')}
          value={otra}
          onChangeText={onOtra}
          error={errorOtra}
          maxLength={MAX_ZONA}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  lectura: { gap: spacing.xs },
});
