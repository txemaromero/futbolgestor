import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import {
  buscarCategorias,
  categoriaDesdeInput,
  ordenarCategorias,
  ordenarDivisiones,
  textoOpcional,
  validarCategoria,
  validarDivision,
  validarRecurso,
  type CategoriaField,
  type CategoriaInput,
  type DivisionField,
  type DivisionInput,
  type RecursoField,
  type RecursoInput,
} from '../../domain/coordinador/estructura';
import type { TranslationKey } from '../../i18n/types';
import {
  eliminarCategoria,
  eliminarDivision,
  eliminarRecurso,
  guardarCategoria,
  guardarDivision,
  guardarRecurso,
} from '../../services/estructura.service';
import { useDraft } from '../../shared/hooks/useDraft';
import { useSubmit } from '../../shared/hooks/useSubmit';
import { useGestionNavigation } from '../navigation';
import { useTemporadaSeleccion } from '../TemporadaSeleccion';
import { useCategorias, useDivisiones, useRecursos } from '../useClubData';

/**
 * Categorías, divisiones y recursos (§8.2): listas con buscador y formularios con borrado
 * lógico. Comparten la misma mecánica: borrador + validación de dominio + servicio.
 */

function useGuardar() {
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useGestionNavigation();
  const submit = useSubmit();
  const ejecutar = useCallback(
    async (
      accion: (clubId: string, actorUid: string) => Promise<unknown>,
      mensaje: TranslationKey,
    ) => {
      if (!clubId || !user) return;
      const result = await submit.run(() => accion(clubId, user.uid));
      if (result.ok) {
        showProfileNotification({ kind: 'success', messageKey: mensaje });
        navigation.goBack();
      }
    },
    [clubId, navigation, showProfileNotification, submit, user],
  );
  return { ...submit, ejecutar, navigation };
}

// ---------------------------------------------------------------------------------------
// Categorías
// ---------------------------------------------------------------------------------------

export function useCategoriasViewModel() {
  const categorias = useCategorias();
  const navigation = useGestionNavigation();
  const [busqueda, setBusqueda] = useState('');
  const lista = useMemo(() => buscarCategorias(categorias ?? [], busqueda), [categorias, busqueda]);
  return {
    state: { categorias: lista, busqueda, loading: categorias === undefined },
    actions: {
      setBusqueda,
      nueva: () => navigation.navigate('CategoriaForm', {}),
      editar: (uid: string) => navigation.navigate('CategoriaForm', { categoriaUid: uid }),
    },
  };
}

const CATEGORIA_VACIA: CategoriaInput = {
  nombre: '',
  edad_min: '',
  edad_max: '',
  genero: 'mixto',
  modalidad: 'F11',
  orden: '0',
};

export function useCategoriaFormViewModel(categoriaUid?: string) {
  const categorias = useCategorias();
  const existente = categorias?.find((c) => c.uid === categoriaUid) ?? null;
  const base = useMemo<CategoriaInput>(
    () =>
      existente
        ? {
            nombre: existente.nombre,
            edad_min: String(existente.edad_min),
            edad_max: String(existente.edad_max),
            genero: existente.genero,
            modalidad: existente.modalidad,
            orden: String(existente.orden),
          }
        : { ...CATEGORIA_VACIA, orden: String((categorias ?? []).length + 1) },
    [existente, categorias],
  );
  const { form, setField } = useDraft<CategoriaInput>(base);
  const [errors, setErrors] = useState<FieldErrors<CategoriaField>>({});
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const g = useGuardar();

  const set = useCallback(
    <K extends CategoriaField>(k: K, v: CategoriaInput[K]) => {
      setField(k, v);
      setErrors((e) => ({ ...e, [k]: undefined }));
    },
    [setField],
  );
  const save = useCallback(async () => {
    const validation = validarCategoria(form);
    setErrors(validation);
    if (hasErrors(validation)) return;
    await g.ejecutar(
      (c, a) => guardarCategoria(c, categoriaUid ?? null, categoriaDesdeInput(form), a),
      'coordinador.guardado',
    );
  }, [categoriaUid, form, g]);
  const eliminar = useCallback(async () => {
    setConfirmarBorrado(false);
    if (categoriaUid)
      await g.ejecutar((c, a) => eliminarCategoria(c, categoriaUid, a), 'coordinador.eliminado');
  }, [categoriaUid, g]);

  return {
    state: {
      form,
      errors,
      formError: g.error,
      submitting: g.submitting,
      editando: Boolean(categoriaUid),
      confirmarBorrado,
    },
    actions: {
      set,
      save,
      eliminar,
      pedirBorrado: () => setConfirmarBorrado(true),
      cancelarBorrado: () => setConfirmarBorrado(false),
    },
  };
}

// ---------------------------------------------------------------------------------------
// Divisiones (por temporada y categoría)
// ---------------------------------------------------------------------------------------

export function useDivisionesViewModel() {
  const { temporadaUid, editable } = useTemporadaSeleccion();
  const divisiones = useDivisiones(temporadaUid);
  const categorias = useCategorias();
  const navigation = useGestionNavigation();
  const grupos = useMemo(
    () =>
      ordenarCategorias(categorias ?? [])
        .map((c) => ({
          categoria: c,
          divisiones: ordenarDivisiones(
            (divisiones ?? []).filter((d) => d.categoria_uid === c.uid),
          ),
        }))
        .filter((g) => g.divisiones.length > 0),
    [categorias, divisiones],
  );
  return {
    state: { grupos, loading: divisiones === undefined || categorias === undefined, editable },
    actions: {
      nueva: () => navigation.navigate('DivisionForm', {}),
      editar: (uid: string) => navigation.navigate('DivisionForm', { divisionUid: uid }),
    },
  };
}

export function useDivisionFormViewModel(divisionUid?: string) {
  const { temporadaUid, editable } = useTemporadaSeleccion();
  const divisiones = useDivisiones(temporadaUid);
  const categorias = useCategorias();
  const existente = divisiones?.find((d) => d.uid === divisionUid) ?? null;
  const base = useMemo<DivisionInput>(
    () =>
      existente
        ? {
            nombre: existente.nombre,
            categoria_uid: existente.categoria_uid,
            nivel: String(existente.nivel),
            es_activa: existente.es_activa,
          }
        : { nombre: '', categoria_uid: null, nivel: '1', es_activa: true },
    [existente],
  );
  const { form, setField } = useDraft<DivisionInput>(base);
  const [errors, setErrors] = useState<FieldErrors<DivisionField>>({});
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const g = useGuardar();

  const set = useCallback(
    <K extends DivisionField>(k: K, v: DivisionInput[K]) => {
      setField(k, v);
      setErrors((e) => ({ ...e, [k]: undefined }));
    },
    [setField],
  );
  const save = useCallback(async () => {
    const validation = validarDivision(form);
    setErrors(validation);
    if (hasErrors(validation) || !temporadaUid || !form.categoria_uid) return;
    const datos = {
      temporada_uid: existente?.temporada_uid ?? temporadaUid,
      categoria_uid: form.categoria_uid,
      nombre: form.nombre.trim(),
      nivel: Number(form.nivel.trim()),
      es_activa: form.es_activa,
    };
    await g.ejecutar(
      (c, a) => guardarDivision(c, divisionUid ?? null, datos, a),
      'coordinador.guardado',
    );
  }, [divisionUid, existente, form, g, temporadaUid]);
  const eliminar = useCallback(async () => {
    setConfirmarBorrado(false);
    if (divisionUid)
      await g.ejecutar((c, a) => eliminarDivision(c, divisionUid, a), 'coordinador.eliminado');
  }, [divisionUid, g]);

  return {
    state: {
      form,
      errors,
      formError: g.error,
      submitting: g.submitting,
      editando: Boolean(divisionUid),
      editable,
      categorias: ordenarCategorias(categorias ?? []),
      confirmarBorrado,
    },
    actions: {
      set,
      save,
      eliminar,
      pedirBorrado: () => setConfirmarBorrado(true),
      cancelarBorrado: () => setConfirmarBorrado(false),
    },
  };
}

// ---------------------------------------------------------------------------------------
// Recursos (RF-008)
// ---------------------------------------------------------------------------------------

export function useRecursosViewModel() {
  const recursos = useRecursos();
  const navigation = useGestionNavigation();
  const lista = useMemo(
    () =>
      [...(recursos ?? [])].sort(
        (a, b) => a.tipo.localeCompare(b.tipo) || a.nombre.localeCompare(b.nombre),
      ),
    [recursos],
  );
  return {
    state: { recursos: lista, loading: recursos === undefined },
    actions: {
      nuevo: () => navigation.navigate('RecursoForm', {}),
      editar: (uid: string) => navigation.navigate('RecursoForm', { recursoUid: uid }),
      disponibilidad: () => navigation.navigate('Disponibilidad'),
    },
  };
}

export function useRecursoFormViewModel(recursoUid?: string) {
  const recursos = useRecursos();
  const existente = recursos?.find((r) => r.uid === recursoUid) ?? null;
  const base = useMemo<RecursoInput>(
    () =>
      existente
        ? {
            tipo: existente.tipo,
            nombre: existente.nombre,
            ubicacion: existente.ubicacion ?? '',
            notas: existente.notas ?? '',
            es_activo: existente.es_activo,
          }
        : { tipo: 'campo', nombre: '', ubicacion: '', notas: '', es_activo: true },
    [existente],
  );
  const { form, setField } = useDraft<RecursoInput>(base);
  const [errors, setErrors] = useState<FieldErrors<RecursoField>>({});
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const g = useGuardar();

  const set = useCallback(
    <K extends RecursoField>(k: K, v: RecursoInput[K]) => {
      setField(k, v);
      setErrors((e) => ({ ...e, [k]: undefined }));
    },
    [setField],
  );
  const save = useCallback(async () => {
    const validation = validarRecurso(form);
    setErrors(validation);
    if (hasErrors(validation)) return;
    const datos = {
      tipo: form.tipo,
      nombre: form.nombre.trim(),
      ubicacion: textoOpcional(form.ubicacion),
      notas: textoOpcional(form.notas),
      es_activo: form.es_activo,
    };
    await g.ejecutar(
      (c, a) => guardarRecurso(c, recursoUid ?? null, datos, a),
      'coordinador.guardado',
    );
  }, [form, g, recursoUid]);
  const eliminar = useCallback(async () => {
    setConfirmarBorrado(false);
    if (recursoUid)
      await g.ejecutar((c, a) => eliminarRecurso(c, recursoUid, a), 'coordinador.eliminado');
  }, [g, recursoUid]);

  return {
    state: {
      form,
      errors,
      formError: g.error,
      submitting: g.submitting,
      editando: Boolean(recursoUid),
      confirmarBorrado,
    },
    actions: {
      set,
      save,
      eliminar,
      pedirBorrado: () => setConfirmarBorrado(true),
      cancelarBorrado: () => setConfirmarBorrado(false),
    },
  };
}
