import { useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  convocadosDe,
  estadoVisible,
  resumenRespuestas,
} from '../../domain/convocatorias/convocatoria';
import { formatDateTime, formatPercent, useI18n } from '../../i18n';
import type { EventoTipo } from '../../models';
import {
  cancelarConvocatoria,
  cerrarConvocatoria,
  recordarPendientes,
} from '../../services/convocatorias.service';
import { compartirTexto } from '../../services/share.service';
import { useSubmit } from '../hooks/useSubmit';
import { useEventosNavigation } from '../calendario/navigation';
import { useEvento } from '../calendario/useEventos';
import {
  useConvocatoria,
  usePermisosEquipo,
  usePersonasPorUid,
  useRespuestas,
} from './useConvocatoriaDatos';

type Confirmacion = 'cerrar' | 'cancelar' | null;

/**
 * Panel del entrenador para una convocatoria (§8.4): confirmados, rechazados con motivo,
 * pendientes y porcentaje en tiempo real; «Recordar a pendientes» (push, Fase 9) o compartir
 * el recordatorio (para quien no tiene la app), cerrar y cancelar.
 */
export function useConvocatoriaPanelViewModel(
  params: { tipo: EventoTipo; eventoUid: string },
  ahora: Date = new Date(),
) {
  const { t, language } = useI18n();
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useEventosNavigation();
  const { evento } = useEvento(params.tipo, params.eventoUid);
  const conv = useConvocatoria(evento?.convocatoria_uid);
  const permisos = usePermisosEquipo(evento?.equipo_uid);
  const respuestas = useRespuestas(permisos.staff ? conv?.uid : null);
  const personas = usePersonasPorUid();
  const submit = useSubmit();
  const [confirmar, setConfirmar] = useState<Confirmacion>(null);

  const convocados = conv ? convocadosDe(conv) : [];
  const resumen = resumenRespuestas(convocados, respuestas ?? []);
  const estado = conv ? estadoVisible(conv, ahora) : null;
  const titulo = conv
    ? conv.evento_tipo === 'partido'
      ? t('eventos.contraRival', { rival: conv.titulo })
      : conv.titulo
    : '';

  const ejecutar = async (accion: 'cerrar' | 'cancelar') => {
    if (!clubId || !user || !conv) return;
    const r = await submit.run(() =>
      accion === 'cerrar'
        ? cerrarConvocatoria(clubId, user.uid, conv.uid)
        : cancelarConvocatoria(clubId, user.uid, conv.uid),
    );
    setConfirmar(null);
    if (r.ok) {
      showProfileNotification({
        kind: 'success',
        messageKey:
          accion === 'cerrar'
            ? 'convocatorias.mensajes.cerrada'
            : 'convocatorias.mensajes.cancelada',
      });
    }
  };

  const recordar = async () => {
    if (!clubId || !conv) return;
    const r = await submit.run(() => recordarPendientes(clubId, conv.uid));
    if (!r.ok) return;
    const { pendientes, notificados } = r.value;
    showProfileNotification(
      notificados > 0
        ? {
            kind: notificados < pendientes ? 'warning' : 'success',
            messageKey:
              notificados < pendientes
                ? 'convocatorias.panel.recordatorioParcial'
                : 'convocatorias.panel.recordatorioEnviado',
            params: { count: notificados, total: pendientes },
          }
        : { kind: 'warning', messageKey: 'convocatorias.panel.recordatorioSinApp' },
    );
  };

  return {
    state: {
      cargando: evento === undefined || (Boolean(evento?.convocatoria_uid) && conv === undefined),
      sinConvocatoria: Boolean(evento) && !evento?.convocatoria_uid,
      sinPermiso: Boolean(evento) && !permisos.staff,
      conv: conv ?? null,
      estado,
      titulo,
      cuando: evento ? formatDateTime(language, evento.inicio) : '',
      resumen,
      porcentaje: resumen.porcentaje === null ? '—' : formatPercent(language, resumen.porcentaje),
      nombre: personas.nombre,
      cargandoRespuestas: respuestas === undefined,
      notificacionFallida: (conv?.notificacion_fallida_uids ?? []).map(personas.nombre),
      puedeEditar:
        permisos.convoca &&
        evento?.estado === 'programado' &&
        (estado === 'borrador' || estado === 'publicada'),
      puedeCerrar: permisos.convoca && conv?.estado === 'publicada',
      puedeCancelar:
        permisos.convoca && (conv?.estado === 'publicada' || conv?.estado === 'borrador'),
      puedeRecordar: estado === 'publicada' && resumen.pendientes.length > 0,
      confirmar,
      submitting: submit.submitting,
      error: submit.error,
    },
    actions: {
      editar: () => navigation.navigate('ConvocatoriaForm', params),
      recordar: () => void recordar(),
      compartirRecordatorio: () =>
        void compartirTexto(
          t('convocatorias.panel.recordatorio', {
            titulo,
            fecha: evento ? formatDateTime(language, evento.inicio) : '',
            nombres: resumen.pendientes.map(personas.nombre).join(', '),
          }),
        ),
      pedirCerrar: () => setConfirmar('cerrar'),
      pedirCancelar: () => setConfirmar('cancelar'),
      cerrarConfirmacion: () => setConfirmar(null),
      confirmarAccion: () => {
        if (confirmar) void ejecutar(confirmar);
      },
    },
  };
}
