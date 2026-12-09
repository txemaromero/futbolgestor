import { useMemo, useState } from 'react';

import { useCategorias, useSistemas } from '../../coordinator/useClubData';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import { desdeClaveDia } from '../../domain/eventos/calendario';
import { esGestionable } from '../../domain/eventos/evento';
import {
  concentracionDe,
  configuracionDe,
  configuracionPorDefecto,
  conHora,
  enteroDeTexto,
  intervaloDePartido,
  partidoAInput,
  partidoNuevo,
  validarPartido,
  type PartidoField,
  type PartidoInput,
} from '../../domain/eventos/validacion';
import { duracionPartidoMin } from '../../domain/intervalos';
import type { Modalidad, Partido } from '../../models';
import {
  actualizarPartido,
  crearPartido,
  nuevoIdEvento,
  subscribeEvento,
  type DatosPartido,
} from '../../services/eventos.service';
import { useDraft } from '../hooks/useDraft';
import { useSubscription } from '../hooks/useSubscription';
import type { EventosParamList } from './navigation';
import { useEventoFormBase } from './useEventoFormBase';

/**
 * Alta y edición de partidos (§8.3): rival, local o visitante, fecha y hora, concentración,
 * lugar, recursos, competición, jornada, partes y minutos (por defecto según la modalidad de la
 * categoría del equipo: F11 2×45, F8 2×30, F7 2×25, FS 2×20) y sistema de juego.
 */
export function usePartidoFormViewModel(
  params: EventosParamList['PartidoForm'],
  hoy: Date = new Date(),
) {
  const uid = params?.uid;
  const base = useEventoFormBase();
  const { clubId } = base;
  const categorias = useCategorias();
  const sistemas = useSistemas();
  const [idNuevo] = useState(() => nuevoIdEvento(clubId ?? ''));

  const existente = useSubscription<Partido>(
    clubId && uid ? `${clubId}|partido|${uid}` : null,
    (_k, onData, onError) =>
      subscribeEvento(
        clubId ?? '',
        'partido',
        uid ?? '',
        (p) => onData(p as Partido | null),
        onError,
      ),
  );

  const modalidadDe = (equipoUid: string | null): Modalidad | null => {
    const equipo = base.equipos?.find((e) => e.uid === equipoUid);
    return categorias?.find((c) => c.uid === equipo?.categoria_uid)?.modalidad ?? null;
  };
  const unicoEquipo = base.gestionables.length === 1 ? (base.gestionables[0]?.uid ?? null) : null;
  const equipoInicial = params?.equipoUid ?? unicoEquipo;
  const modalidadInicial = modalidadDe(equipoInicial);
  const valores = useMemo<PartidoInput>(() => {
    if (existente) return partidoAInput(existente);
    const dia = (params?.dia && desdeClaveDia(params.dia)) || hoy;
    return partidoNuevo(dia, equipoInicial, modalidadInicial);
    // `hoy` solo cuenta en el primer render (la fecha propuesta).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existente, params?.dia, equipoInicial, modalidadInicial]);
  const { form, setField } = useDraft<PartidoInput>(valores);
  const [errors, setErrors] = useState<FieldErrors<PartidoField>>({});

  const editando = Boolean(uid);
  const temporada = base.temporada ?? null;
  const modalidad = modalidadDe(form.equipo_uid);
  const config = configuracionDe(form);
  const duracion =
    Number.isFinite(config.partes) && Number.isFinite(config.minutos_por_parte)
      ? duracionPartidoMin(config)
      : null;

  const set = <K extends PartidoField>(k: K, v: PartidoInput[K]) => {
    setField(k, v);
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  /** Al cambiar de equipo en un partido nuevo, las partes pasan a las de su modalidad. */
  const elegirEquipo = (equipoUid: string | null) => {
    set('equipo_uid', equipoUid);
    if (!editando) {
      const porDefecto = configuracionPorDefecto(modalidadDe(equipoUid));
      set('partes', String(porDefecto.partes));
      set('minutos_por_parte', String(porDefecto.minutos_por_parte));
      set('sistema_juego_uid', null);
    }
  };

  const alternarRecurso = (recursoUid: string) => {
    const seleccionados = form.recurso_uids.includes(recursoUid)
      ? form.recurso_uids.filter((r) => r !== recursoUid)
      : [...form.recurso_uids, recursoUid];
    set('recurso_uids', seleccionados);
    const recurso = base.recursosActivos.find((r) => r.uid === recursoUid);
    if (
      !form.lugar.trim() &&
      recurso &&
      recurso.tipo === 'campo' &&
      seleccionados.includes(recursoUid)
    ) {
      set('lugar', recurso.ubicacion ? `${recurso.nombre} · ${recurso.ubicacion}` : recurso.nombre);
    }
  };

  const save = async () => {
    const validation = validarPartido(form, temporada);
    setErrors(validation);
    if (hasErrors(validation) || !clubId || !base.actorUid || !temporada || !form.equipo_uid)
      return;
    const actor = base.actorUid;
    const equipoUid = form.equipo_uid;
    const jornada = enteroDeTexto(form.jornada);
    const datos: Omit<DatosPartido, 'equipo_uid' | 'temporada_uid'> = {
      rival: form.rival.trim(),
      condicion: form.condicion,
      fecha_inicio: conHora(form.dia, form.hora_inicio),
      hora_concentracion: concentracionDe(form) ?? undefined,
      lugar: form.lugar.trim(),
      recurso_uids: form.recurso_uids,
      competicion: form.competicion,
      jornada: jornada ?? undefined,
      configuracion: { partes: config.partes, minutos_por_parte: config.minutos_por_parte },
      sistema_juego_uid: form.sistema_juego_uid ?? undefined,
    };
    const temporadaUid = existente?.temporada_uid ?? temporada.uid;
    const etiqueta = [base.nombre.equipo(equipoUid), datos.rival].join(' · ');
    const intervalo = intervaloDePartido(form);
    await base.intentar({
      temporadaUid,
      ocurrencias: [
        {
          uid: uid ?? null,
          tipo: 'partido',
          equipo_uid: equipoUid,
          inicio: intervalo.inicio,
          fin: intervalo.fin,
          recurso_uids: form.recurso_uids,
        },
      ],
      guardar: async () => {
        if (uid) {
          const r = await actualizarPartido(clubId, actor, uid, datos, etiqueta);
          return {
            mensaje: r.cambioImportante
              ? 'eventos.form.guardadoUltimaHora'
              : 'eventos.form.guardado',
          };
        }
        await crearPartido(
          clubId,
          actor,
          { ...datos, equipo_uid: equipoUid, temporada_uid: temporadaUid },
          idNuevo,
        );
        return { mensaje: 'eventos.form.partidoCreado' };
      },
    });
  };

  return {
    state: {
      form,
      errors,
      editando,
      cargando: editando && existente === undefined,
      noEncontrado: editando && existente === null,
      soloLectura: Boolean(existente) && !esGestionable(existente as Partido),
      sinTemporada: !temporada,
      equipos: base.gestionables,
      equipoFijo: editando,
      recursos: base.recursosActivos,
      sistemas: (sistemas ?? []).filter((s) => !modalidad || s.modalidad === modalidad),
      duracion,
      submitting: base.submitting,
      formError: base.error,
      temporada,
      conflictos: base.conflictos,
      nombre: base.nombre,
    },
    actions: { set, elegirEquipo, alternarRecurso, save },
  };
}
