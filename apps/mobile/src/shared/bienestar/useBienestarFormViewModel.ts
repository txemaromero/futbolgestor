import { useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import { useCategorias, useEquipos } from '../../coordinator/useClubData';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import {
  datosPost,
  datosPre,
  duracionPorDefecto,
  estadoFormulario,
  postAInput,
  postVacio,
  PRE_VACIO,
  preAInput,
  preguntaFaseMenstrual,
  sePuedeRellenar,
  validarPost,
  validarPre,
  ventana,
  type PostField,
  type PostInput,
  MOLESTIA_NUEVA,
  type MolestiaInput,
  type PreField,
  type PreInput,
} from '../../domain/bienestar/formularios';
import type {
  Bienestar,
  BienestarCiclo,
  BienestarPost,
  BienestarPre,
  EventoTipo,
  FaseBienestar,
  FaseMenstrual,
  Partido,
} from '../../models';
import { subscribeCiclo, subscribeFormulario } from '../../services/bienestar.service';
import { getDatosPrivados } from '../../services/personas.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDraft } from '../hooks/useDraft';
import { useSubmit } from '../hooks/useSubmit';
import { useSubscription } from '../hooks/useSubscription';
import { useEventosNavigation } from '../calendario/navigation';
import { useEvento } from '../calendario/useEventos';
import { useJugadoresPropios, usePersonasPorUid } from '../convocatorias/useConvocatoriaDatos';

/** El formulario de un jugador para un evento y su fase del ciclo (solo pre). */
export function useFormularioJugador(eventoUid: string, jugadorUid: string, fase: FaseBienestar) {
  const { clubId } = useClub();
  const registro = useSubscription<Bienestar>(
    clubId ? `${clubId}|bien|${eventoUid}|${jugadorUid}|${fase}` : null,
    (_k, onData, onError) =>
      subscribeFormulario(clubId ?? '', eventoUid, jugadorUid, fase, onData, onError),
  );
  return registro;
}

/**
 * Formularios de bienestar (§8.6, RF-009): pre (24 h antes hasta el inicio) y post (del final
 * a 24 h después), rellenados por el jugador o su familiar y editables 24 h. El pre pregunta la
 * fase del ciclo en equipos femeninos, o mixtos si la jugadora lo activó en su perfil.
 */
export function useBienestarFormViewModel(
  params: { tipo: EventoTipo; eventoUid: string; fase: FaseBienestar; jugadorUid: string },
  ahora: Date = new Date(),
) {
  const { tipo, eventoUid, fase, jugadorUid } = params;
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const { ejecutar } = useConnectivity();
  const { activeRole } = useRole();
  const navigation = useEventosNavigation();
  const { doc, evento } = useEvento(tipo, eventoUid);
  const propios = useJugadoresPropios();
  const personas = usePersonasPorUid();
  const equipos = useEquipos(evento?.temporada_uid ?? null);
  const categorias = useCategorias();
  const registro = useFormularioJugador(eventoUid, jugadorUid, fase);
  const submit = useSubmit();

  const equipo = equipos?.find((e) => e.uid === evento?.equipo_uid) ?? null;
  const genero = categorias?.find((c) => c.uid === equipo?.categoria_uid)?.genero ?? null;
  // En equipos mixtos, la preferencia de la jugadora (su `privado/datos`).
  const privado = useAsyncData(
    clubId && fase === 'pre' && genero === 'mixto' ? `${clubId}|privado|${jugadorUid}` : null,
    () => getDatosPrivados(clubId ?? '', jugadorUid),
  );
  const pregunta =
    fase === 'pre' &&
    preguntaFaseMenstrual(genero, privado.data?.registrar_fase_menstrual === true);
  const ciclo = useSubscription<BienestarCiclo>(
    clubId && pregunta ? `${clubId}|ciclo|${eventoUid}|${jugadorUid}` : null,
    (_k, onData, onError) => subscribeCiclo(clubId ?? '', eventoUid, jugadorUid, onData, onError),
  );

  const duracion = evento
    ? duracionPorDefecto({
        ...evento,
        configuracion: tipo === 'partido' ? (doc as Partido | null)?.configuracion : undefined,
      })
    : 60;
  const basePre = useMemo<PreInput>(
    () =>
      registro && registro.fase === 'pre'
        ? preAInput(registro as BienestarPre, ciclo?.fase_menstrual ?? null)
        : { ...PRE_VACIO, fase_menstrual: ciclo?.fase_menstrual ?? null },
    [registro, ciclo],
  );
  const basePost = useMemo<PostInput>(
    () =>
      registro && registro.fase === 'post'
        ? postAInput(registro as BienestarPost)
        : postVacio(duracion),
    [registro, duracion],
  );
  const pre = useDraft<PreInput>(basePre);
  const post = useDraft<PostInput>(basePost);
  const [errores, setErrores] = useState<FieldErrors<PreField | PostField>>({});

  const estado = evento ? estadoFormulario(fase, evento, registro ?? null, ahora) : null;
  const permitido = propios.includes(jugadorUid);

  const setPre = <K extends PreField>(k: K, v: PreInput[K]) => {
    pre.setField(k, v);
    setErrores((e) => ({ ...e, [k]: undefined }));
  };
  const setPost = <K extends PostField>(k: K, v: PostInput[K]) => {
    post.setField(k, v);
    setErrores((e) => ({ ...e, [k]: undefined }));
  };

  const guardar = async () => {
    if (!clubId || !user || !evento || !estado || !sePuedeRellenar(estado)) return;
    const v: FieldErrors<PreField | PostField> =
      fase === 'pre' ? validarPre(pre.form) : validarPost(post.form);
    setErrores(v);
    if (hasErrors(v)) return;
    const editando = Boolean(registro);
    const r = await submit.run(
      () =>
        ejecutar(
          {
            tipo: 'bienestar',
            datos: {
              evento: {
                tipo,
                uid: eventoUid,
                equipo_uid: evento.equipo_uid,
                inicio: evento.inicio,
              },
              jugadorUid,
              formulario:
                fase === 'pre'
                  ? { fase: 'pre', datos: datosPre(pre.form) }
                  : { fase: 'post', datos: datosPost(post.form) },
              ...(pregunta ? { faseMenstrual: pre.form.fase_menstrual } : {}),
            },
          },
          { clubId, actorUid: user.uid },
        ),
      { sinConexion: true },
    );
    if (!r.ok) return;
    showProfileNotification(
      r.value.estado === 'pendiente'
        ? { kind: 'info', messageKey: 'offline.guardadoSinConexion' }
        : {
            kind: 'success',
            messageKey: editando ? 'bienestar.form.editado' : 'bienestar.form.guardado',
          },
    );
    navigation.goBack();
  };

  return {
    state: {
      cargando: evento === undefined || registro === undefined,
      noEncontrado: evento === null,
      permitido,
      evento: evento ?? null,
      fase,
      estado,
      abreEl: evento ? ventana(fase, evento).inicio : null,
      editable: estado !== null && sePuedeRellenar(estado),
      pre: pre.form,
      post: post.form,
      preguntaCiclo: pregunta,
      errores,
      nombre: personas.nombre(jugadorUid),
      /** El familiar rellena en nombre de su tutelado. */
      mostrarNombre: activeRole === 'familiar',
      submitting: submit.submitting,
      error: submit.error,
    },
    actions: {
      setPre,
      setPost,
      anadirMolestia: () => setPre('molestias', [...pre.form.molestias, { ...MOLESTIA_NUEVA }]),
      setMolestia: (i: number, cambio: Partial<MolestiaInput>) =>
        setPre(
          'molestias',
          pre.form.molestias.map((m, j) => (j === i ? { ...m, ...cambio } : m)),
        ),
      quitarMolestia: (i: number) =>
        setPre(
          'molestias',
          pre.form.molestias.filter((_, j) => j !== i),
        ),
      setFaseMenstrual: (f: FaseMenstrual | null) => setPre('fase_menstrual', f),
      guardar,
    },
  };
}
