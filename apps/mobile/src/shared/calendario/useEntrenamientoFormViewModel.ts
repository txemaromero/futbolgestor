import { useMemo, useState } from 'react';

import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import { textoOpcional } from '../../domain/coordinador/estructura';
import { desdeClaveDia } from '../../domain/eventos/calendario';
import { esGestionable } from '../../domain/eventos/evento';
import { ocurrencias, type DiaSemana } from '../../domain/eventos/repeticion';
import {
  algunoFueraDeTemporada,
  aplicarCambios,
  cambiosDeEdicion,
  hayCambios,
  siguientesDeSerie,
  type AlcanceSerie,
} from '../../domain/eventos/serie';
import {
  entrenamientoAInput,
  entrenamientoNuevo,
  hastaPorDefecto,
  intervaloDeEntrenamiento,
  repeticionDe,
  validarEntrenamiento,
  type EntrenamientoField,
  type EntrenamientoInput,
} from '../../domain/eventos/validacion';
import type { Entrenamiento } from '../../models';
import {
  actualizarEntrenamiento,
  actualizarSerieEntrenamientos,
  cargarSerie,
  crearEntrenamientos,
  idsSerie,
  nuevoIdEvento,
  subscribeEvento,
} from '../../services/eventos.service';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDraft } from '../hooks/useDraft';
import { useSubscription } from '../hooks/useSubscription';
import type { EventosParamList } from './navigation';
import { useEventoFormBase } from './useEventoFormBase';

/**
 * Alta y edición de entrenamientos (§8.3): fecha, horas, lugar, recursos, título,
 * descripción y objetivos, con repetición semanal opcional al crear (N eventos en un batch).
 * Al editar la fecha, la hora o el lugar con la convocatoria publicada, es un cambio de
 * última hora (Journey 2). Un entrenamiento de una serie se edita solo o junto con los siguientes
 * de la serie que siguen programados (BL-11, ADR-0080).
 */
export function useEntrenamientoFormViewModel(
  params: EventosParamList['EntrenamientoForm'],
  hoy: Date = new Date(),
) {
  const uid = params?.uid;
  const base = useEventoFormBase();
  const { clubId } = base;
  const [idNuevo] = useState(() => nuevoIdEvento(clubId ?? ''));

  const existente = useSubscription<Entrenamiento>(
    clubId && uid ? `${clubId}|entrenamiento|${uid}` : null,
    (_k, onData, onError) =>
      subscribeEvento(
        clubId ?? '',
        'entrenamiento',
        uid ?? '',
        (e) => onData(e as Entrenamiento | null),
        onError,
      ),
  );
  // Los siguientes de su serie, para editarlos juntos (BL-11).
  const serieUid = existente?.serie_uid ?? null;
  const equipoSerie = existente?.equipo_uid ?? '';
  const serieDocs = useAsyncData<Entrenamiento[]>(
    clubId && serieUid && equipoSerie ? `${clubId}|serie|${equipoSerie}|${serieUid}` : null,
    () => cargarSerie(clubId ?? '', equipoSerie, serieUid ?? ''),
  );
  const siguientes =
    existente && serieDocs.data ? siguientesDeSerie(serieDocs.data, existente) : null;
  const serie = siguientes && siguientes.length > 1 ? siguientes : null;
  const [alcance, setAlcance] = useState<AlcanceSerie>('este');

  const unicoEquipo = base.gestionables.length === 1 ? (base.gestionables[0]?.uid ?? null) : null;
  const valores = useMemo<EntrenamientoInput>(() => {
    if (existente) return entrenamientoAInput(existente);
    const dia = (params?.dia && desdeClaveDia(params.dia)) || hoy;
    return entrenamientoNuevo(dia, params?.equipoUid ?? unicoEquipo);
    // `hoy` solo cuenta en el primer render (la fecha propuesta).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existente, params?.dia, params?.equipoUid, unicoEquipo]);
  const { form, setField } = useDraft<EntrenamientoInput>(valores);
  const [errors, setErrors] = useState<FieldErrors<EntrenamientoField>>({});

  const editando = Boolean(uid);
  const temporada = base.temporada ?? null;
  const intervalo = intervaloDeEntrenamiento(form);
  const nuevos = ocurrencias(intervalo, editando ? null : repeticionDe(form));

  const set = <K extends EntrenamientoField>(k: K, v: EntrenamientoInput[K]) => {
    setField(k, v);
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const alternarRecurso = (recursoUid: string) => {
    const seleccionados = form.recurso_uids.includes(recursoUid)
      ? form.recurso_uids.filter((r) => r !== recursoUid)
      : [...form.recurso_uids, recursoUid];
    set('recurso_uids', seleccionados);
    // Al elegir un campo sin lugar escrito, el lugar se rellena con el campo.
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

  const alternarRepetir = (repetir: boolean) => {
    set('repetir', repetir);
    if (repetir && !form.repetir_hasta) set('repetir_hasta', hastaPorDefecto(form.dia, temporada));
  };

  const alternarDia = (d: DiaSemana) =>
    set(
      'dias_repeticion',
      form.dias_repeticion.includes(d)
        ? form.dias_repeticion.filter((x) => x !== d)
        : [...form.dias_repeticion, d].sort(),
    );

  const save = async () => {
    const validation = validarEntrenamiento(form, temporada);
    setErrors(validation);
    if (hasErrors(validation) || !clubId || !base.actorUid || !temporada || !form.equipo_uid)
      return;
    const actor = base.actorUid;
    const equipoUid = form.equipo_uid;
    const datos = {
      lugar: form.lugar.trim(),
      recurso_uids: form.recurso_uids,
      titulo: textoOpcional(form.titulo),
      descripcion: textoOpcional(form.descripcion),
      objetivos: textoOpcional(form.objetivos),
    };
    const temporadaUid = existente?.temporada_uid ?? temporada.uid;
    const etiqueta = [base.nombre.equipo(equipoUid), datos.titulo].filter(Boolean).join(' · ');

    // Este y los siguientes de la serie: a cada uno, solo lo que ha cambiado (ADR-0080).
    const cambios =
      existente && serie && alcance === 'siguientes'
        ? cambiosDeEdicion(entrenamientoAInput(existente), form)
        : null;
    if (serie && cambios && hayCambios(cambios)) {
      const ediciones = serie.map((e) => ({ uid: e.uid, ...aplicarCambios(e, cambios) }));
      const intervalos = ediciones.map((e) => e.intervalo);
      if (algunoFueraDeTemporada(intervalos, temporada)) {
        setErrors({ dia: 'eventos.errores.serieFueraTemporada' });
        return;
      }
      const uids = ediciones.map((e) => e.uid);
      await base.intentar({
        temporadaUid,
        ocurrencias: ediciones.map((e) => ({
          uid: e.uid,
          tipo: 'entrenamiento',
          equipo_uid: equipoUid,
          inicio: e.intervalo.inicio,
          fin: e.intervalo.fin,
          recurso_uids: e.datos.recurso_uids,
        })),
        excluir: uids,
        guardar: async () => {
          const r = await actualizarSerieEntrenamientos(
            clubId,
            actor,
            uids,
            cambios,
            base.nombre.equipo(equipoUid),
          );
          return {
            mensaje:
              r.cambiosImportantes > 0
                ? 'eventos.form.guardadosSerieUltimaHora'
                : 'eventos.form.guardadosSerie',
            params: { count: r.actualizados },
          };
        },
      });
      return;
    }

    await base.intentar({
      temporadaUid,
      ocurrencias: nuevos.intervalos.map((i) => ({
        uid: uid ?? null,
        tipo: 'entrenamiento',
        equipo_uid: equipoUid,
        inicio: i.inicio,
        fin: i.fin,
        recurso_uids: form.recurso_uids,
      })),
      guardar: async () => {
        if (uid) {
          const r = await actualizarEntrenamiento(clubId, actor, uid, datos, intervalo, etiqueta);
          return {
            mensaje: r.cambioImportante
              ? 'eventos.form.guardadoUltimaHora'
              : 'eventos.form.guardado',
          };
        }
        const ids = idsSerie(idNuevo, nuevos.intervalos.length);
        await crearEntrenamientos(
          clubId,
          actor,
          { ...datos, equipo_uid: equipoUid, temporada_uid: temporadaUid },
          nuevos.intervalos,
          ids,
        );
        return { mensaje: 'eventos.form.creados', params: { count: ids.length } };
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
      soloLectura: Boolean(existente) && !esGestionable(existente as Entrenamiento),
      sinTemporada: !temporada,
      equipos: base.gestionables,
      /** El equipo no se cambia al editar. */
      equipoFijo: editando,
      recursos: base.recursosActivos,
      numOcurrencias: nuevos.intervalos.length,
      /** Entrenamiento de una serie con otros programados después: se puede editar con ellos. */
      serie: serie ? { total: serie.length } : null,
      alcance,
      submitting: base.submitting,
      formError: base.error,
      temporada,
      conflictos: base.conflictos,
      nombre: base.nombre,
    },
    actions: { set, alternarRecurso, alternarRepetir, alternarDia, setAlcance, save },
  };
}
