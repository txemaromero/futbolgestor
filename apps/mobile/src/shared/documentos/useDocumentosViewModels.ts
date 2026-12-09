import { useEffect, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useRole } from '../../contexts/RoleContext';
import { useEquipos } from '../../coordinator/useClubData';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import {
  documentoAInput,
  documentoVacio,
  estadoCaducidad,
  estadoDocumentosJugador,
  formatoDe,
  nombreSugerido,
  ordenarDocumentos,
  resumenAcceso,
  tamanoEnUnidades,
  validarDocumento,
  type DocumentoField,
  type DocumentoInput,
  type EstadoDocumentosJugador,
  type ModoAcceso,
} from '../../domain/documentos/documentos';
import { useEquipoActivo } from '../../entrenador/EquipoActivo';
import type { DocumentoMedico } from '../../models';
import {
  abrirDocumento,
  editarDocumento,
  eliminarDocumento,
  nuevoDocumentoId,
  subirDocumento,
  subscribeDocumento,
  subscribeDocumentosClub,
  subscribeDocumentosJugadores,
} from '../../services/documentos.service';
import {
  elegirFicheroDocumento,
  limpiarTemporales,
  type OrigenFichero,
} from '../../services/ficheros.service';
import { usePersonasPorUid } from '../convocatorias/useConvocatoriaDatos';
import { useDraft } from '../hooks/useDraft';
import { errorMessageKey, useSubmit } from '../hooks/useSubmit';
import { useSubscription } from '../hooks/useSubscription';
import { useDocumentosNavigation } from './navigation';

/** Documento listo para pintar: caducidad, formato y tamaño ya calculados. */
export interface DocumentoFila {
  documento: DocumentoMedico;
  caducidad: ReturnType<typeof estadoCaducidad>;
  formato: 'pdf' | 'imagen';
  tamano: ReturnType<typeof tamanoEnUnidades>;
}

function aFila(d: DocumentoMedico, hoy: Date): DocumentoFila {
  return {
    documento: d,
    caducidad: estadoCaducidad(d.caduca_en, hoy),
    formato: formatoDe(d.content_type) ?? 'pdf',
    tamano: tamanoEnUnidades(d.tamano_bytes),
  };
}

/** «Hoy» fijo durante la vida de la pantalla (y en los tests). */
function useHoy(hoyFijo?: Date): Date {
  const [hoy] = useState(() => hoyFijo ?? new Date());
  return hoy;
}

/** Los ficheros temporales no sobreviven a la pantalla (ADR-0063). */
function useLimpiarTemporalesAlSalir(): void {
  useEffect(() => () => limpiarTemporales(), []);
}

/**
 * Documentos de un jugador (§8.10): el propio (jugador), el tutelado elegido (familiar) o el
 * de la ruta (entrenador y coordinador). Ver y descargar registran el acceso; el coordinador
 * edita y elimina; el coordinador y la familia suben.
 */
export function useDocumentosViewModel(
  params: { jugadorUid?: string; documentoId?: string } | undefined,
  hoyFijo?: Date,
) {
  const hoy = useHoy(hoyFijo);
  const { user } = useAuth();
  const { clubId, miembro } = useClub();
  const { activeRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const navigation = useDocumentosNavigation();
  const personas = usePersonasPorUid();
  const submit = useSubmit();
  const [elegido, setElegido] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState<{ uid: string; modo: ModoAcceso } | null>(null);
  const [aEliminar, setAEliminar] = useState<DocumentoMedico | null>(null);
  useLimpiarTemporalesAlSalir();

  // Desde una notificación solo llega el documento: su jugador sale de él.
  const documentoId = params?.documentoId ?? null;
  const enlazado = useSubscription<DocumentoMedico>(
    clubId && documentoId && !params?.jugadorUid ? `${clubId}|documento|${documentoId}` : null,
    (_k, onData, onError) => subscribeDocumento(clubId ?? '', documentoId ?? '', onData, onError),
  );

  const tutelados = useMemo(
    () => (activeRole === 'familiar' && miembro ? [...miembro.jugadores_tutelados] : []),
    [activeRole, miembro],
  );
  const pedido = params?.jugadorUid ?? enlazado?.jugador_uid ?? null;
  let jugadorUid: string | null;
  if (activeRole === 'jugador') jugadorUid = miembro?.persona_uid ?? null;
  else if (activeRole === 'familiar') {
    const candidato = elegido ?? pedido;
    jugadorUid = candidato && tutelados.includes(candidato) ? candidato : (tutelados[0] ?? null);
  } else jugadorUid = pedido;

  const documentos = useSubscription<DocumentoMedico[]>(
    clubId && jugadorUid ? `${clubId}|documentos|${jugadorUid}` : null,
    (_k, onData, onError) =>
      subscribeDocumentosJugadores(clubId ?? '', [jugadorUid ?? ''], onData, onError),
  );

  const nombreJugador = jugadorUid ? personas.nombre(jugadorUid) : '';
  const esFamiliaDelJugador = activeRole === 'familiar' && tutelados.includes(jugadorUid ?? '');

  const abrir = async (d: DocumentoMedico, modo: ModoAcceso) => {
    if (!clubId || !user || abriendo) return;
    setAbriendo({ uid: d.uid, modo });
    try {
      await submit.run(() =>
        abrirDocumento(clubId, user.uid, d, modo, resumenAcceso(nombreJugador, d.nombre)),
      );
    } finally {
      setAbriendo(null);
    }
  };

  return {
    state: {
      cargando:
        (Boolean(documentoId) && !params?.jugadorUid && enlazado === undefined) ||
        (Boolean(jugadorUid) && documentos === undefined),
      jugadorUid,
      jugador: nombreJugador,
      mostrarJugador: activeRole === 'entrenador' || activeRole === 'coordinador',
      tutelados:
        tutelados.length > 1
          ? tutelados.map((uid) => ({ value: uid, label: personas.nombre(uid) }))
          : [],
      lista: ordenarDocumentos(documentos ?? [], hoy).map((d) => aFila(d, hoy)),
      destacado: documentoId,
      puedeSubir: Boolean(jugadorUid) && (activeRole === 'coordinador' || esFamiliaDelJugador),
      puedeGestionar: activeRole === 'coordinador',
      abriendo,
      aEliminar,
      submitting: submit.submitting,
      error: submit.error,
    },
    actions: {
      elegirTutelado: (uid: string | null) => uid && setElegido(uid),
      subir: () => jugadorUid && navigation.navigate('DocumentoForm', { jugadorUid }),
      editar: (d: DocumentoMedico) =>
        navigation.navigate('DocumentoForm', { jugadorUid: d.jugador_uid, documentoId: d.uid }),
      ver: (d: DocumentoMedico) => abrir(d, 'ver'),
      descargar: (d: DocumentoMedico) => abrir(d, 'descargar'),
      pedirEliminar: (d: DocumentoMedico) => setAEliminar(d),
      cancelarEliminar: () => setAEliminar(null),
      confirmarEliminar: async () => {
        const d = aEliminar;
        setAEliminar(null);
        if (!clubId || !user || !d) return;
        const r = await submit.run(() => eliminarDocumento(clubId, user.uid, d));
        if (r.ok)
          showProfileNotification({ kind: 'success', messageKey: 'documentos.eliminar.hecho' });
      },
    },
  };
}

/**
 * Subir un documento (coordinador y familia del jugador) o editar sus datos (coordinador).
 * El ID del documento nuevo se fija al elegir el fichero: un reintento no lo duplica y otro
 * fichero estrena ID (ADR-0063).
 */
export function useDocumentoFormViewModel(
  params: { jugadorUid: string; documentoId?: string },
  hoyFijo?: Date,
) {
  const hoy = useHoy(hoyFijo);
  const { jugadorUid, documentoId } = params;
  const { user } = useAuth();
  const { clubId, miembro } = useClub();
  const { activeRole } = useRole();
  const { showProfileNotification } = useNotifications();
  const navigation = useDocumentosNavigation();
  const personas = usePersonasPorUid();
  const existente = useSubscription<DocumentoMedico>(
    clubId && documentoId ? `${clubId}|documento|${documentoId}` : null,
    (_k, onData, onError) => subscribeDocumento(clubId ?? '', documentoId ?? '', onData, onError),
  );
  const base = useMemo<DocumentoInput>(
    () => (existente ? documentoAInput(existente) : documentoVacio(hoy)),
    [existente, hoy],
  );
  const { form, setField } = useDraft<DocumentoInput>(base);
  const [errores, setErrores] = useState<FieldErrors<DocumentoField>>({});
  const [idNuevo, setIdNuevo] = useState<string | null>(null);
  const [eligiendo, setEligiendo] = useState(false);
  const submit = useSubmit();
  const nuevo = !documentoId;

  const esFamilia =
    activeRole === 'familiar' && Boolean(miembro?.jugadores_tutelados.includes(jugadorUid));
  const permitido = nuevo
    ? activeRole === 'coordinador' || esFamilia
    : activeRole === 'coordinador';

  const set = <K extends DocumentoField>(k: K, v: DocumentoInput[K]) => {
    setField(k, v);
    setErrores((e) => ({ ...e, [k]: undefined }));
  };

  const elegir = async (origen: OrigenFichero) => {
    if (!clubId || eligiendo) return;
    setEligiendo(true);
    submit.setError(null);
    try {
      const r = await elegirFicheroDocumento(origen);
      if (r.status === 'denegado') submit.setError('documentos.form.permisoDenegado');
      if (r.status !== 'elegido') return;
      set('fichero', r.fichero);
      setIdNuevo(nuevoDocumentoId(clubId));
      if (!form.nombre.trim()) set('nombre', nombreSugerido(r.fichero.nombre));
    } catch (error) {
      submit.setError(
        errorMessageKey(error) === 'errors.unknown'
          ? 'documentos.form.errorEleccion'
          : errorMessageKey(error),
      );
    } finally {
      setEligiendo(false);
    }
  };

  const guardar = async () => {
    const v = validarDocumento(form, { nuevo, hoy });
    setErrores(v);
    if (hasErrors(v) || !clubId || !user || !miembro || !form.fecha_documento) return;
    const fichero = form.fichero;
    if (nuevo && (!fichero || !idNuevo)) return;
    const fecha_documento = form.fecha_documento;
    const comunes = {
      tipo: form.tipo,
      nombre: form.nombre.trim(),
      fecha_documento,
      caduca_en: form.caduca_en,
    };
    const r = await submit.run(async () => {
      if (!nuevo || !fichero || !idNuevo) {
        return editarDocumento(clubId, user.uid, documentoId ?? '', comunes);
      }
      return subirDocumento(
        clubId,
        user.uid,
        idNuevo,
        {
          ...comunes,
          jugador_uid: jugadorUid,
          equipo_uid: personas.persona(jugadorUid)?.equipo_uid ?? null,
          subido_por: miembro.persona_uid,
        },
        fichero,
      );
    });
    if (!r.ok) return;
    showProfileNotification({
      kind: 'success',
      messageKey: nuevo ? 'documentos.form.subido' : 'documentos.form.guardado',
    });
    navigation.goBack();
  };

  return {
    state: {
      cargando: Boolean(documentoId) && existente === undefined,
      noEncontrado: Boolean(documentoId) && existente === null,
      sinPermiso: !permitido,
      nuevo,
      jugador: personas.nombre(jugadorUid),
      form,
      fichero: form.fichero
        ? { nombre: form.fichero.nombre, tamano: tamanoEnUnidades(form.fichero.tamano) }
        : null,
      errores,
      hoy,
      eligiendo,
      submitting: submit.submitting,
      error: submit.error,
    },
    actions: { set, elegir, guardar, quitarCaducidad: () => set('caduca_en', null) },
  };
}

export type FiltroDocumentos = 'todos' | 'atencion';

export interface JugadorDocumentos {
  uid: string;
  nombre: string;
  fotoUrl?: string;
  equipo: string | null;
  total: number;
  estado: EstadoDocumentosJugador;
}

const ORDEN_ESTADO: Record<EstadoDocumentosJugador, number> = {
  caducado: 0,
  caduca_pronto: 1,
  sin_documentos: 2,
  al_dia: 3,
};

/**
 * Documentos por jugador (§8.10): el entrenador ve la plantilla de su equipo activo; el
 * coordinador, los jugadores del club o de un equipo (el actual de cada jugador, como las
 * reglas). Con «Requieren atención», solo los que tienen algo caducado o a punto de caducar.
 */
export function useDocumentosEquipoViewModel(hoyFijo?: Date) {
  const hoy = useHoy(hoyFijo);
  const { clubId, temporada } = useClub();
  const { activeRole } = useRole();
  const navigation = useDocumentosNavigation();
  const activo = useEquipoActivo();
  const personas = usePersonasPorUid();
  const equipos = useEquipos(temporada?.uid ?? null);
  const [filtro, setFiltro] = useState<FiltroDocumentos>('todos');
  const [equipoFiltro, setEquipoFiltro] = useState<string | null>(null);
  const coordinador = activeRole === 'coordinador';

  const equipoUid = coordinador ? equipoFiltro : activo.equipoUid;
  const equipo = equipos?.find((e) => e.uid === equipoUid) ?? null;
  const nombreEquipo = (uid: string | null | undefined) =>
    (uid && equipos?.find((e) => e.uid === uid)?.nombre) || null;

  const jugadores: string[] = coordinador
    ? personas.todas
        .filter(
          (p) =>
            p.roles.includes('jugador') &&
            p.estado !== 'baja' &&
            (!equipoFiltro || p.equipo_uid === equipoFiltro),
        )
        .map((p) => p.uid)
    : [...(equipo?.jugadores_uids ?? [])];
  const claveJugadores = [...jugadores].sort().join(',');

  const documentos = useSubscription<DocumentoMedico[]>(
    !clubId
      ? null
      : coordinador
        ? `${clubId}|documentos-club`
        : jugadores.length > 0
          ? `${clubId}|documentos-eq|${claveJugadores}`
          : null,
    (_k, onData, onError) =>
      coordinador
        ? subscribeDocumentosClub(clubId ?? '', onData, onError)
        : subscribeDocumentosJugadores(clubId ?? '', jugadores, onData, onError),
  );

  const filas: JugadorDocumentos[] = jugadores
    .map((uid) => {
      const suyos = (documentos ?? []).filter((d) => d.jugador_uid === uid);
      const persona = personas.persona(uid);
      return {
        uid,
        nombre: personas.nombre(uid),
        fotoUrl: persona?.foto_url,
        equipo: coordinador ? nombreEquipo(persona?.equipo_uid) : null,
        total: suyos.length,
        estado: estadoDocumentosJugador(suyos, hoy),
      };
    })
    .filter((f) => filtro === 'todos' || f.estado === 'caducado' || f.estado === 'caduca_pronto')
    .sort(
      (a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || a.nombre.localeCompare(b.nombre),
    );

  return {
    state: {
      coordinador,
      sinEquipo: !coordinador && !activo.equipoUid,
      equipo: coordinador ? null : (equipo?.nombre ?? null),
      cargando:
        personas.cargando ||
        (!coordinador && equipos === undefined) ||
        (documentos === undefined && (coordinador || jugadores.length > 0)),
      filtro,
      equipoFiltro,
      equiposOpciones: coordinador
        ? (equipos ?? []).map((e) => ({ value: e.uid, label: e.nombre }))
        : [],
      filas,
    },
    actions: {
      setFiltro: (f: FiltroDocumentos | null) => setFiltro(f ?? 'todos'),
      setEquipoFiltro,
      abrir: (jugadorUid: string) => navigation.navigate('Documentos', { jugadorUid }),
    },
  };
}
