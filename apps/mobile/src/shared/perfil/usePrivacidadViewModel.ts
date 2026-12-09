import { useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useBloqueo } from '../../contexts/BloqueoContext';
import { useIntroduccion } from '../../contexts/IntroduccionContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  nombreFicheroExportacion,
  resumirExportacion,
  serializarExportacion,
} from '../../domain/rgpd/exportacion';
import type { MetodoBiometrico } from '../../domain/seguridad/bloqueo';
import { useI18n } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import type { RootNavigation, TipoLegal } from '../../navigation/types';
import { recopilarMisDatos } from '../../services/exportacion.service';
import { compartirTexto } from '../../services/ficheros.service';
import { useSubmit } from '../hooks/useSubmit';

export interface PrivacidadViewModel {
  state: {
    biometria: {
      disponible: boolean;
      activada: boolean;
      metodo: MetodoBiometrico;
      cambiando: boolean;
    };
    exportando: boolean;
    errorExportacion: TranslationKey | null;
    hayIntroduccion: boolean;
  };
  actions: {
    cambiarBiometria: (activar: boolean) => Promise<void>;
    exportar: () => Promise<void>;
    abrirLegal: (tipo: TipoLegal) => void;
    repetirIntroduccion: () => Promise<void>;
  };
}

/**
 * Privacidad y seguridad del Perfil (§14): bloqueo con biometría, exportar mis datos (JSON
 * compartible), política de privacidad, términos y volver a ver la introducción.
 */
export function usePrivacidadViewModel(): PrivacidadViewModel {
  const { user } = useAuth();
  const { t } = useI18n();
  const { showProfileNotification } = useNotifications();
  const navigation = useNavigation<RootNavigation>();
  const bloqueo = useBloqueo();
  const introduccion = useIntroduccion();
  const exportacion = useSubmit();
  const [cambiando, setCambiando] = useState(false);
  const uid = user?.uid;

  const cambiarBiometria = useCallback(
    async (activar: boolean) => {
      setCambiando(true);
      const resultado = await bloqueo.cambiarBiometria(activar);
      setCambiando(false);
      if (resultado === 'ok') {
        showProfileNotification({
          kind: 'success',
          messageKey: activar ? 'seguridad.biometriaActivada' : 'seguridad.biometriaDesactivada',
        });
      } else if (resultado === 'no_disponible') {
        showProfileNotification({ kind: 'warning', messageKey: 'bloqueo.errores.noDisponible' });
      } else if (resultado === 'fallo') {
        showProfileNotification({ kind: 'error', messageKey: 'bloqueo.errores.fallo' });
      }
    },
    [bloqueo, showProfileNotification],
  );

  const exportar = useCallback(async () => {
    if (!uid) return;
    const resultado = await exportacion.run(async () => {
      const datos = await recopilarMisDatos(uid);
      const ahora = new Date();
      await compartirTexto(
        nombreFicheroExportacion(ahora),
        serializarExportacion(datos, ahora),
        'application/json',
        t('exportacion.compartir'),
      );
      return resumirExportacion(datos);
    });
    if (!resultado.ok) return;
    showProfileNotification(
      resultado.value.noDisponibles > 0
        ? {
            kind: 'warning',
            messageKey: 'exportacion.parcial',
            params: { count: resultado.value.noDisponibles },
          }
        : { kind: 'success', messageKey: 'exportacion.lista' },
    );
  }, [exportacion, showProfileNotification, t, uid]);

  return {
    state: {
      biometria: {
        disponible: bloqueo.disponible,
        activada: bloqueo.activada,
        metodo: bloqueo.metodo,
        cambiando,
      },
      exportando: exportacion.submitting,
      errorExportacion: exportacion.error,
      hayIntroduccion: introduccion.rol !== null,
    },
    actions: {
      cambiarBiometria,
      exportar,
      abrirLegal: (tipo) => navigation.navigate('Legal', { tipo }),
      repetirIntroduccion: introduccion.repetir,
    },
  };
}
