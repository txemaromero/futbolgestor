import { useConnectivity } from '../../contexts/ConnectivityContext';
import { formatDateTime, useI18n } from '../../i18n';
import { OfflineBanner } from '../../ui/components';

/**
 * Banner del modo offline bajo la cabecera (§13): sin conexión, «Modo offline · Datos
 * actualizados el {fecha}» y los cambios pendientes; con conexión, solo mientras queden cambios
 * por sincronizar.
 */
export function OfflineAviso() {
  const { t, language } = useI18n();
  const { online, actualizadoEn, pendientes, sincronizando } = useConnectivity();
  if (online && pendientes.length === 0) return null;
  const detalle =
    pendientes.length > 0 ? t('offline.pendientes', { count: pendientes.length }) : undefined;
  if (online) {
    return (
      <OfflineBanner
        offline={false}
        testID="offline-banner"
        titulo={sincronizando ? t('offline.sincronizando') : (detalle ?? '')}
        detalle={sincronizando ? detalle : undefined}
      />
    );
  }
  return (
    <OfflineBanner
      offline
      testID="offline-banner"
      titulo={
        actualizadoEn
          ? t('offline.banner', { fecha: formatDateTime(language, actualizadoEn) })
          : t('offline.bannerSinFecha')
      }
      detalle={detalle}
    />
  );
}
