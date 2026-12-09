import { useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useCategorias, useEquipos } from '../../coordinator/useClubData';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import {
  ausentesEventoAnterior,
  cierrePorDefecto,
  convocadosDe,
  eventoAnterior,
  indicadoresJugadores,
  pocosJugadores,
  propuestaConvocatoria,
  tituloConvocatoria,
  validarConvocatoria,
  type ConvocatoriaField,
  type ConvocatoriaInput,
} from '../../domain/convocatorias/convocatoria';
import {
  agruparConflictos,
  desdeAgenda,
  detectarConflictos,
  franjaConsulta,
  type ResumenConflictos,
} from '../../domain/eventos/conflictos';
import { eventosCalendario } from '../../domain/eventos/evento';
import { conHora } from '../../domain/eventos/validacion';
import { sumarDias } from '../../domain/intervalos';
import type { EventoTipo, Persona } from '../../models';
import {
  cargarContextoEquipo,
  cargarRespuestasYAsistencia,
  guardarConvocatoria,
} from '../../services/convocatorias.service';
import { cargarAgenda, cargarEventos } from '../../services/eventos.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDraft } from '../hooks/useDraft';
import { useSubmit } from '../hooks/useSubmit';
import { useEventosNavigation } from '../calendario/navigation';
import { useEvento } from '../calendario/useEventos';
import { useConvocatoria, usePermisosEquipo, usePersonasPorUid } from './useConvocatoriaDatos';

/** Orden de la lista: dorsal y, después, nombre. */
function porDorsal(a: Persona | null, b: Persona | null): number {
  const da = a?.numero_camiseta ?? 999;
  const db = b?.numero_camiseta ?? 999;
  return da - db || `${a?.nombre ?? ''}`.localeCompare(`${b?.nombre ?? ''}`);
}

type Paso =
  { tipo: 'pocos'; necesarios: number } | { tipo: 'conflictos'; resumen: ResumenConflictos };

/**
 * Crear o editar la convocatoria de un evento (§8.4, CU-02): jugadores del equipo con
 * indicadores (🔴 lesión, 🟡 sanción, ⚪ faltó al anterior), jugadores de otros equipos,
 * mensaje y cierre. Una convocatoria nueva propone la plantilla sin los lesionados ni, en los
 * partidos, los sancionados (BL-13). Publicar avisa si hay menos jugadores que la modalidad y
 * de los conflictos de los convocados (eventos solapados, lesiones y sanciones).
 */
export function useConvocatoriaFormViewModel(
  params: { tipo: EventoTipo; eventoUid: string },
  ahora: Date = new Date(),
) {
  const { tipo, eventoUid } = params;
  const { user } = useAuth();
  const { clubId, club } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useEventosNavigation();
  const { evento } = useEvento(tipo, eventoUid);
  const conv = useConvocatoria(evento?.convocatoria_uid);
  const equipos = useEquipos(evento?.temporada_uid ?? null);
  const categorias = useCategorias();
  const personas = usePersonasPorUid();
  const permisos = usePermisosEquipo(evento?.equipo_uid);
  const submit = useSubmit();
  const [paso, setPaso] = useState<Paso | null>(null);
  const [errors, setErrors] = useState<FieldErrors<ConvocatoriaField>>({});

  const equipo = equipos?.find((e) => e.uid === evento?.equipo_uid) ?? null;
  const modalidad = categorias?.find((c) => c.uid === equipo?.categoria_uid)?.modalidad ?? null;
  const plantilla = useMemo(
    () =>
      [...(equipo?.jugadores_uids ?? [])].sort((a, b) =>
        porDorsal(personas.persona(a), personas.persona(b)),
      ),
    [equipo, personas],
  );
  const horasCierre = club?.configuracion.horas_cierre_convocatoria ?? 0;

  // Lesiones y sanciones del equipo: indicadores y propuesta de una convocatoria nueva.
  const claveDatos = clubId && evento && permisos.convoca ? `${clubId}|${tipo}|${eventoUid}` : null;
  const contexto = useAsyncData(claveDatos, () =>
    cargarContextoEquipo(clubId ?? '', evento?.equipo_uid ?? ''),
  );
  const nueva = Boolean(evento) && !evento?.convocatoria_uid;
  const equipoUid = evento?.equipo_uid ?? '';
  const propuesta = useMemo(
    () =>
      propuestaConvocatoria(
        plantilla,
        indicadoresJugadores(plantilla, {
          equipoUid,
          salud: contexto.data?.salud ?? [],
          sanciones: contexto.data?.sanciones ?? [],
          ausentesAnterior: new Set(),
          lesionados: contexto.data?.lesionados,
        }),
        tipo,
      ),
    [plantilla, equipoUid, contexto.data, tipo],
  );

  const base = useMemo<ConvocatoriaInput>(() => {
    if (conv) {
      return {
        jugadores_uids: [...conv.jugadores_uids],
        jugadores_externos_uids: [...conv.jugadores_externos_uids],
        mensaje: conv.mensaje ?? '',
        cierre_respuestas_en: conv.cierre_respuestas_en ?? null,
      };
    }
    return {
      jugadores_uids: [...propuesta.convocados],
      jugadores_externos_uids: [],
      mensaje: '',
      cierre_respuestas_en: evento ? cierrePorDefecto(evento.inicio, horasCierre) : null,
    };
  }, [conv, propuesta, evento, horasCierre]);
  const { form, setField } = useDraft<ConvocatoriaInput>(base);

  // Indicadores: lesiones y sanciones del equipo y ausentes del evento anterior.
  const anteriores = useAsyncData(claveDatos, async () => {
    if (!clubId || !evento) return new Set<string>();
    const datos = await cargarEventos(
      clubId,
      [evento.equipo_uid],
      sumarDias(evento.inicio, -60),
      evento.inicio,
    );
    const previo = eventoAnterior(eventosCalendario(datos.entrenamientos, datos.partidos), evento);
    if (!previo) return new Set<string>();
    const r = await cargarRespuestasYAsistencia(clubId, previo);
    return ausentesEventoAnterior(r.respuestas, r.asistencias);
  });
  // Las lesiones de los externos salen de su resumen de disponibilidad (BL-14).
  const indicadores = indicadoresJugadores([...plantilla, ...form.jugadores_externos_uids], {
    equipoUid: evento?.equipo_uid ?? '',
    salud: contexto.data?.salud ?? [],
    sanciones: contexto.data?.sanciones ?? [],
    ausentesAnterior: anteriores.data ?? new Set(),
    lesionados: contexto.data?.lesionados,
  });
  const lesionadosClub = useMemo(() => new Set(contexto.data?.lesionados ?? []), [contexto.data]);

  // Jugadores de otros equipos de la temporada.
  const otrosEquipos = (equipos ?? []).filter((e) => e.uid !== equipo?.uid && e.es_activo);
  const externosDisponibles = otrosEquipos
    .flatMap((e) => e.jugadores_uids.map((uid) => ({ uid, equipo: e.nombre })))
    .filter((x) => !form.jugadores_externos_uids.includes(x.uid) && !plantilla.includes(x.uid));

  const set = <K extends ConvocatoriaField>(k: K, v: ConvocatoriaInput[K]) => {
    setField(k, v);
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const alternarJugador = (uid: string) =>
    set(
      'jugadores_uids',
      form.jugadores_uids.includes(uid)
        ? form.jugadores_uids.filter((u) => u !== uid)
        : plantilla.filter((u) => u === uid || form.jugadores_uids.includes(u)),
    );

  const editable =
    Boolean(evento) &&
    evento?.estado === 'programado' &&
    permisos.convoca &&
    (!conv || conv.estado === 'borrador' || conv.estado === 'publicada');

  const guardar = async (publicar: boolean) => {
    if (!clubId || !user || !evento) return;
    const yaPublicada = conv?.estado === 'publicada';
    const r = await submit.run(() =>
      guardarConvocatoria(
        clubId,
        user.uid,
        {
          evento_tipo: tipo,
          evento_uid: eventoUid,
          titulo: tituloConvocatoria(evento, equipo?.nombre ?? evento.titulo),
          mensaje: form.mensaje.trim() || undefined,
          jugadores_uids: form.jugadores_uids,
          jugadores_externos_uids: form.jugadores_externos_uids,
          cierre_respuestas_en: form.cierre_respuestas_en,
        },
        { publicar },
      ),
    );
    if (!r.ok) return;
    setPaso(null);
    if (r.value.estado === 'publicada' && !yaPublicada) {
      showProfileNotification({
        kind: 'success',
        messageKey: 'convocatorias.mensajes.publicada',
        params: { count: r.value.nuevas.length },
      });
    } else {
      showProfileNotification({
        kind: 'success',
        messageKey:
          r.value.estado === 'publicada'
            ? 'convocatorias.mensajes.actualizada'
            : 'convocatorias.mensajes.borrador',
      });
    }
    navigation.goBack();
  };

  const validar = (publicar: boolean): boolean => {
    if (!evento) return false;
    const v = validarConvocatoria(form, { fechaEvento: evento.inicio, ahora, publicar });
    setErrors(v);
    return !hasErrors(v);
  };

  /** Conflictos de los convocados: eventos solapados, lesiones y sanciones (§8.4). */
  const comprobarConflictos = async () => {
    if (!clubId || !evento) return;
    const objetivo = {
      uid: eventoUid,
      tipo,
      equipo_uid: evento.equipo_uid,
      inicio: evento.inicio,
      fin: evento.fin,
      recurso_uids: evento.recurso_uids,
      jugadores_uids: convocadosDe(form),
    };
    const franja = franjaConsulta([objetivo]);
    const r = await submit.run(async () => {
      const agenda = franja
        ? await cargarAgenda(clubId, evento.temporada_uid, franja.inicio, franja.fin)
        : [];
      return detectarConflictos(objetivo, agenda.map(desdeAgenda), {
        equipos: equipos ?? [],
        salud: contexto.data?.salud ?? [],
        sanciones: contexto.data?.sanciones ?? [],
        lesionados: contexto.data?.lesionados,
      }).filter((c) => c.tipo === 'jugador' || c.tipo === 'lesion' || c.tipo === 'sancion');
    });
    if (!r.ok) return;
    if (r.value.length > 0) {
      setPaso({ tipo: 'conflictos', resumen: agruparConflictos(r.value) });
      return;
    }
    await guardar(true);
  };

  const publicar = async () => {
    if (!validar(true)) return;
    const necesarios = pocosJugadores(convocadosDe(form).length, modalidad);
    if (necesarios !== null) {
      setPaso({ tipo: 'pocos', necesarios });
      return;
    }
    await comprobarConflictos();
  };

  return {
    state: {
      // Una convocatoria nueva espera a las lesiones y sanciones para proponer a quién convocar.
      cargando:
        evento === undefined ||
        (Boolean(evento?.convocatoria_uid) && conv === undefined) ||
        (nueva && contexto.loading),
      noEncontrado: evento === null,
      editable,
      sinPermiso: Boolean(evento) && !permisos.convoca,
      evento: evento ?? null,
      conv: conv ?? null,
      publicada: conv?.estado === 'publicada',
      form,
      errors,
      plantilla: plantilla.map((uid) => ({
        uid,
        nombre: personas.nombre(uid),
        persona: personas.persona(uid),
        seleccionado: form.jugadores_uids.includes(uid),
        indicadores: indicadores[uid],
      })),
      externos: form.jugadores_externos_uids.map((uid) => ({
        uid,
        nombre: personas.nombre(uid),
        persona: personas.persona(uid),
        indicadores: indicadores[uid],
      })),
      /** Jugadores de otros equipos para añadir; `lesion`: tiene una lesión activa (BL-14). */
      externosDisponibles: externosDisponibles.map((x) => ({
        value: x.uid,
        label: personas.nombre(x.uid),
        sublabel: x.equipo,
        lesion: lesionadosClub.has(x.uid),
      })),
      numConvocados: convocadosDe(form).length,
      /** Lesionados o sancionados que la propuesta dejó sin marcar y siguen sin marcar. */
      sinMarcar: conv
        ? []
        : propuesta.fuera.filter((uid) => !form.jugadores_uids.includes(uid)).map(personas.nombre),
      paso,
      submitting: submit.submitting,
      formError: submit.error,
      nombre: {
        equipo: (uid: string) => (equipos ?? []).find((e) => e.uid === uid)?.nombre ?? uid,
        recurso: (uid: string) => uid,
        persona: personas.nombre,
      },
    },
    actions: {
      alternarJugador,
      marcarTodos: () => set('jugadores_uids', [...plantilla]),
      desmarcarTodos: () => set('jugadores_uids', []),
      anadirExterno: (uid: string) =>
        set('jugadores_externos_uids', [...form.jugadores_externos_uids, uid]),
      quitarExterno: (uid: string) =>
        set(
          'jugadores_externos_uids',
          form.jugadores_externos_uids.filter((u) => u !== uid),
        ),
      setMensaje: (v: string) => set('mensaje', v),
      setCierreDia: (d: Date) => {
        const hora = form.cierre_respuestas_en ?? evento?.inicio ?? d;
        set('cierre_respuestas_en', conHora(d, hora));
      },
      setCierreHora: (h: Date) => {
        const dia = form.cierre_respuestas_en ?? evento?.inicio ?? h;
        set('cierre_respuestas_en', conHora(dia, h));
      },
      guardarBorrador: async () => {
        if (validar(false)) await guardar(false);
      },
      publicar,
      continuarPocos: () => {
        setPaso(null);
        void comprobarConflictos();
      },
      guardarIgualmente: () => void guardar(true),
      revisar: () => setPaso(null),
    },
  };
}

export type ConvocatoriaFormState = ReturnType<typeof useConvocatoriaFormViewModel>['state'];
