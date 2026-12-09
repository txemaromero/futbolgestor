import { useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useConnectivity } from '../../contexts/ConnectivityContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useEquipos } from '../../coordinator/useClubData';
import {
  actualizarFila,
  alternarFila,
  filasIniciales,
  fijarEstado,
  nadiePresente,
  resumenAsistencia,
  type FilaAsistencia,
} from '../../domain/convocatorias/asistencia';
import { convocadosDe } from '../../domain/convocatorias/convocatoria';
import { validarMotivoCancelacion } from '../../domain/eventos/validacion';
import { claveAsistencia } from '../../domain/offline/cola';
import { useI18n } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import type {
  Asistencia,
  Entrenamiento,
  EstadoAsistencia,
  EventoTipo,
  MotivoAusencia,
  Partido,
} from '../../models';
import { subscribeAsistencias } from '../../services/asistencia.service';
import { cancelarEvento } from '../../services/eventos.service';
import { useSubmit } from '../hooks/useSubmit';
import { useSubscription } from '../hooks/useSubscription';
import { useEventosNavigation } from '../calendario/navigation';
import { useEvento } from '../calendario/useEventos';
import {
  useConvocatoria,
  usePermisosEquipo,
  usePersonasPorUid,
  useRespuestas,
} from '../convocatorias/useConvocatoriaDatos';

/** Selector de motivo abierto para una fila (Ausente o Justificado). */
interface SelectorMotivo {
  jugadorUid: string;
  estado: Exclude<EstadoAsistencia, 'presente'>;
}

/**
 * Pasar lista (CU-04) y validar la asistencia de un partido (§8.5). La lista son los
 * convocados (o la plantilla si no hay convocatoria): primero los confirmados. Por defecto,
 * presentes salvo los que rechazaron. Se edita sobre lo guardado («Registrado el … por …»).
 * Sin conexión, la lista queda en la cola offline y se ve con «Pendiente de sincronización»
 * hasta que se envía (§13).
 */
export function usePaseListaViewModel(params: { tipo: EventoTipo; eventoUid: string }) {
  const { tipo, eventoUid } = params;
  const { t } = useI18n();
  const { user } = useAuth();
  const { clubId, miembro } = useClub();
  const { showProfileNotification } = useNotifications();
  const { ejecutar, pendienteDe } = useConnectivity();
  const navigation = useEventosNavigation();
  const { doc, evento } = useEvento(tipo, eventoUid);
  const permisos = usePermisosEquipo(evento?.equipo_uid);
  const conv = useConvocatoria(evento?.convocatoria_uid);
  const respuestas = useRespuestas(permisos.staff ? conv?.uid : null);
  const equipos = useEquipos(evento?.temporada_uid ?? null);
  const personas = usePersonasPorUid();
  const registros = useSubscription<Asistencia[]>(
    clubId && permisos.staff ? `${clubId}|${tipo}|${eventoUid}|asistencia` : null,
    (_k, onData, onError) => subscribeAsistencias(clubId ?? '', tipo, eventoUid, onData, onError),
  );
  const submit = useSubmit();
  const [cambios, setCambios] = useState<Record<string, FilaAsistencia>>({});
  const [selector, setSelector] = useState<SelectorMotivo | null>(null);
  const [modo, setModo] = useState<'lista' | 'uno'>('lista');
  const [indice, setIndice] = useState(0);
  const [nadie, setNadie] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [motivoCancelacion, setMotivoCancelacion] = useState('');
  const [errorMotivo, setErrorMotivo] = useState<TranslationKey | null>(null);

  const conConvocatoria =
    Boolean(conv) && conv?.estado !== 'borrador' && conv?.estado !== 'cancelada';
  const jugadores = useMemo(() => {
    if (conConvocatoria && conv) return convocadosDe(conv);
    return equipos?.find((e) => e.uid === evento?.equipo_uid)?.jugadores_uids ?? [];
  }, [conConvocatoria, conv, equipos, evento]);
  const mapaRespuestas = useMemo(
    () => new Map((conConvocatoria ? (respuestas ?? []) : []).map((r) => [r.uid, r])),
    [conConvocatoria, respuestas],
  );
  const existentes = useMemo(() => new Map((registros ?? []).map((r) => [r.uid, r])), [registros]);
  const base = useMemo(
    () => filasIniciales(jugadores, mapaRespuestas, existentes),
    [jugadores, mapaRespuestas, existentes],
  );
  const enCola = pendienteDe(claveAsistencia(tipo, eventoUid));
  const pendientes = useMemo(
    () =>
      enCola?.tipo === 'asistencia'
        ? new Map(enCola.datos.filas.map((f) => [f.jugador_uid, f]))
        : null,
    [enCola],
  );
  const filas = base.map((f) => cambios[f.jugador_uid] ?? pendientes?.get(f.jugador_uid) ?? f);
  const resumen = resumenAsistencia(filas);

  const cambiar = (jugadorUid: string, cambio: (f: FilaAsistencia) => FilaAsistencia) => {
    const actual = filas.find((f) => f.jugador_uid === jugadorUid);
    if (!actual) return;
    const [nueva] = actualizarFila([actual], jugadorUid, cambio);
    if (nueva) setCambios((c) => ({ ...c, [jugadorUid]: nueva }));
  };

  const partido = tipo === 'partido' ? (doc as Partido | null | undefined) : null;
  const entrenamiento = tipo === 'entrenamiento' ? (doc as Entrenamiento | null | undefined) : null;
  const disponible =
    Boolean(doc) && doc?.estado !== 'cancelado' && !(partido && partido.acta_cerrada);

  const textoResumen = [
    t('asistencia.presentes', { count: resumen.presentes }),
    `${t('asistencia.ausentes', { count: resumen.ausentes })}${
      resumen.ausentesLesion > 0
        ? ` ${t('asistencia.porLesion', { count: resumen.ausentesLesion })}`
        : ''
    }`,
    t('asistencia.justificados', { count: resumen.justificados }),
  ].join(', ');

  const guardar = async () => {
    if (!clubId || !user || !miembro) return;
    const r = await submit.run(
      () =>
        ejecutar(
          {
            tipo: 'asistencia',
            datos: { actorPersonaUid: miembro.persona_uid, tipo, eventoUid, filas },
          },
          { clubId, actorUid: user.uid },
        ),
      { sinConexion: true },
    );
    if (!r.ok) return;
    setCambios({});
    showProfileNotification(
      r.value.estado === 'pendiente'
        ? { kind: 'info', messageKey: 'offline.guardadoSinConexion' }
        : {
            kind: 'success',
            messageKey: 'asistencia.guardada',
            params: { resumen: textoResumen },
          },
    );
    navigation.goBack();
  };

  return {
    state: {
      cargando:
        evento === undefined ||
        registros === undefined ||
        (Boolean(evento?.convocatoria_uid) && conv === undefined),
      sinPermiso: Boolean(evento) && !permisos.staff,
      disponible,
      esPartido: tipo === 'partido',
      evento: evento ?? null,
      filas: filas.map((f) => ({
        ...f,
        nombre: personas.nombre(f.jugador_uid),
        persona: personas.persona(f.jugador_uid),
        respuesta: conConvocatoria
          ? (mapaRespuestas.get(f.jugador_uid)?.estado ?? 'pendiente')
          : null,
      })),
      resumen,
      textoResumen,
      registradoEn: entrenamiento?.asistencia_registrada_en ?? null,
      registradoPor: entrenamiento?.asistencia_registrada_por
        ? personas.nombre(entrenamiento.asistencia_registrada_por)
        : null,
      validada: partido?.asistencia_validada ?? false,
      /** Guardada sin conexión y aún sin enviar (§13). */
      pendienteSincronizar: pendientes !== null,
      selector,
      modo,
      indice: Math.min(indice, Math.max(0, filas.length - 1)),
      nadie,
      cancelando,
      motivoCancelacion,
      errorMotivo,
      submitting: submit.submitting,
      error: submit.error,
    },
    actions: {
      alternar: (uid: string) => cambiar(uid, alternarFila),
      marcar: (uid: string, estado: EstadoAsistencia) => {
        if (estado === 'presente') cambiar(uid, (f) => fijarEstado(f, 'presente'));
        else setSelector({ jugadorUid: uid, estado });
      },
      elegirMotivo: (motivo: MotivoAusencia | null) => {
        if (!selector) return;
        cambiar(selector.jugadorUid, (f) => fijarEstado(f, selector.estado, motivo ?? undefined));
        setSelector(null);
      },
      cerrarSelector: () => setSelector(null),
      setModo,
      anterior: () => setIndice((i) => Math.max(0, i - 1)),
      siguiente: () => setIndice((i) => Math.min(filas.length - 1, i + 1)),
      guardar: () => {
        // Entrenamiento sin nadie presente: «¿El entrenamiento fue cancelado?» (§8.5).
        if (tipo === 'entrenamiento' && nadiePresente(filas)) {
          setNadie(true);
          return;
        }
        void guardar();
      },
      volverALista: () => setNadie(false),
      pedirCancelar: () => {
        setNadie(false);
        setCancelando(true);
      },
      setMotivoCancelacion: (m: string) => {
        setMotivoCancelacion(m);
        setErrorMotivo(null);
      },
      cerrarCancelacion: () => setCancelando(false),
      confirmarCancelacion: async () => {
        const e = validarMotivoCancelacion(motivoCancelacion);
        setErrorMotivo(e);
        if (e || !clubId || !user || !evento) return;
        const nombreEquipo = (equipos ?? []).find((x) => x.uid === evento.equipo_uid)?.nombre ?? '';
        const r = await submit.run(() =>
          cancelarEvento(
            clubId,
            user.uid,
            tipo,
            eventoUid,
            motivoCancelacion,
            [nombreEquipo, evento.titulo].filter(Boolean).join(' · '),
          ),
        );
        if (!r.ok) return;
        setCancelando(false);
        showProfileNotification({ kind: 'success', messageKey: 'eventos.detalle.cancelado' });
        navigation.goBack();
      },
    },
  };
}
