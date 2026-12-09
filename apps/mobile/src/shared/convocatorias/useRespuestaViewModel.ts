import { useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import {
  admiteRespuestas,
  convocadosDe,
  type NuevaRespuesta,
} from '../../domain/convocatorias/convocatoria';
import { claveRespuesta } from '../../domain/offline/cola';
import type { MotivoAusencia } from '../../models';
import { ventanaPre } from '../../domain/bienestar/formularios';
import { useSubmit } from '../hooks/useSubmit';
import { useAbrirBienestar } from '../bienestar/useBienestarSeccionViewModel';
import { useConvocatoria, usePersonasPorUid, useRespuesta } from './useConvocatoriaDatos';

/**
 * Confirmar asistencia (§8.4, CU-03): «Confirmar» en un toque y «No puedo» con motivo y
 * comentario opcionales. Responde el jugador o su familiar (en nombre del tutelado) mientras
 * la convocatoria esté publicada y antes del cierre. Sin conexión, la respuesta queda en la
 * cola offline y se muestra con «Pendiente de sincronización» (§13).
 */
export function useRespuestaViewModel(
  convId: string | null | undefined,
  jugadorUid: string,
  ahora: Date = new Date(),
) {
  const { user } = useAuth();
  const { clubId, miembro } = useClub();
  const { activeRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const { ejecutar, pendienteDe } = useConnectivity();
  const conv = useConvocatoria(convId);
  const respuesta = useRespuesta(convId, jugadorUid);
  const personas = usePersonasPorUid();
  const submit = useSubmit();
  const abrirBienestar = useAbrirBienestar();
  const [cambiando, setCambiando] = useState(false);
  const [rechazo, setRechazo] = useState<{
    motivo: MotivoAusencia | null;
    comentario: string;
  } | null>(null);

  const convocado =
    Boolean(conv) &&
    convocadosDe(conv ?? { jugadores_uids: [], jugadores_externos_uids: [] }).includes(jugadorUid);
  const abierta = Boolean(conv) && admiteRespuestas(conv ?? { estado: 'borrador' }, ahora);
  const enCola = conv ? pendienteDe(claveRespuesta(conv.uid, jugadorUid)) : null;
  const pendiente = enCola?.tipo === 'respuesta_convocatoria' ? enCola.datos.respuesta : null;
  const estado = pendiente?.estado ?? respuesta?.estado ?? 'pendiente';
  const respondida = estado !== 'pendiente';

  const enviar = async (nueva: NuevaRespuesta) => {
    if (!clubId || !user || !miembro || !conv) return;
    const r = await submit.run(
      () =>
        ejecutar(
          {
            tipo: 'respuesta_convocatoria',
            datos: {
              convId: conv.uid,
              jugadorUid,
              respondidoPor: miembro.persona_uid,
              respuesta: nueva,
              equipoSalud: personas.persona(jugadorUid)?.equipo_uid ?? null,
            },
          },
          { clubId, actorUid: user.uid },
        ),
      { sinConexion: true },
    );
    if (!r.ok) return;
    setCambiando(false);
    setRechazo(null);
    if (r.value.estado === 'pendiente') {
      showProfileNotification({ kind: 'info', messageKey: 'offline.guardadoSinConexion' });
      return;
    }
    showProfileNotification({
      kind: 'success',
      messageKey:
        nueva.estado === 'confirmada'
          ? 'convocatorias.respuesta.confirmada'
          : 'convocatorias.respuesta.rechazada',
    });
  };

  return {
    state: {
      cargando: conv === undefined || respuesta === undefined,
      /** Solo se muestra a los convocados. */
      visible: convocado,
      conv: conv ?? null,
      nombre: personas.nombre(jugadorUid),
      /** El familiar ve el nombre del tutelado. */
      mostrarNombre: activeRole === 'familiar',
      estado,
      respuesta: respuesta ?? null,
      /** Respondida sin conexión y aún sin enviar (§13). */
      pendienteSincronizar: pendiente !== null,
      abierta,
      cancelada: conv?.estado === 'cancelada',
      /** Bienestar previo abierto (24 h antes del inicio) y el jugador no ha dicho que no va. */
      bienestarPre:
        Boolean(conv) &&
        conv?.estado === 'publicada' &&
        estado !== 'rechazada' &&
        ahora.getTime() >= ventanaPre({ inicio: conv.fecha_evento }).inicio.getTime() &&
        ahora.getTime() < conv.fecha_evento.getTime(),
      /** Botones visibles: pendiente o «Cambiar respuesta». */
      botones: abierta && (!respondida || cambiando),
      puedeCambiar: abierta && respondida && !cambiando,
      rechazo,
      submitting: submit.submitting,
      error: submit.error,
    },
    actions: {
      confirmar: () => void enviar({ estado: 'confirmada' }),
      noPuedo: () => setRechazo({ motivo: null, comentario: '' }),
      setMotivo: (motivo: MotivoAusencia | null) => setRechazo((r) => (r ? { ...r, motivo } : r)),
      setComentario: (comentario: string) => setRechazo((r) => (r ? { ...r, comentario } : r)),
      enviarRechazo: () =>
        void enviar({
          estado: 'rechazada',
          motivo: rechazo?.motivo ?? undefined,
          comentario: rechazo?.comentario,
        }),
      cerrarRechazo: () => setRechazo(null),
      cambiar: () => setCambiando(true),
      abrirBienestar: () => {
        if (conv) {
          abrirBienestar({
            tipo: conv.evento_tipo,
            eventoUid: conv.evento_uid,
            fase: 'pre',
            jugadorUid,
          });
        }
      },
    },
  };
}
