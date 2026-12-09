import { useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import { actualizarPreferenciaCiclo, getDatosPrivados } from '../../services/personas.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { useSubmit } from '../hooks/useSubmit';

/** Preferencia «registrar la fase del ciclo» en el `privado/datos` de la jugadora (§8.6). */
export function useCicloPerfilViewModel() {
  const { user } = useAuth();
  const { clubId, miembro } = useClub();
  const { activeRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const personaUid = activeRole === 'jugador' ? (miembro?.persona_uid ?? null) : null;
  const datos = useAsyncData(clubId && personaUid ? `${clubId}|privado|${personaUid}` : null, () =>
    getDatosPrivados(clubId ?? '', personaUid ?? ''),
  );
  const [local, setLocal] = useState<boolean | null>(null);
  const submit = useSubmit();
  const activado = local ?? datos.data?.registrar_fase_menstrual === true;
  return {
    state: {
      // Sin datos privados (aún no creados por el coordinador) no hay dónde guardarla.
      visible: Boolean(personaUid) && Boolean(datos.data),
      cargando: datos.loading,
      activado,
      submitting: submit.submitting,
    },
    actions: {
      cambiar: async (valor: boolean) => {
        if (!clubId || !user || !personaUid) return;
        setLocal(valor);
        const r = await submit.run(() =>
          actualizarPreferenciaCiclo(clubId, user.uid, personaUid, valor),
        );
        if (r.ok)
          showProfileNotification({ kind: 'success', messageKey: 'bienestar.perfil.guardado' });
        else setLocal(null);
      },
    },
  };
}
