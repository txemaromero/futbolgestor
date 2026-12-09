import { useCallback, useMemo, useState } from 'react';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { hasErrors, type FieldErrors } from '../../domain/auth/validation';
import {
  cambiarModalidad,
  cambiarPuesto,
  desplazarPosicion,
  moverPosicion,
  PASO_EDITOR,
  posicionesIniciales,
  validarSistema,
  type SistemaField,
  type SistemaInput,
} from '../../domain/coordinador/sistemas';
import { compararTexto } from '../../domain/texto';
import { JUGADORES_POR_MODALIDAD, MODALIDADES, type Modalidad, type Posicion } from '../../models';
import {
  eliminarSistema,
  guardarSistema,
  sembrarSistemasPredefinidos,
} from '../../services/estructura.service';
import { useDraft } from '../../shared/hooks/useDraft';
import { useSubmit } from '../../shared/hooks/useSubmit';
import { useGestionNavigation } from '../navigation';
import { useSistemas } from '../useClubData';

/** Sistemas de juego (RF-015): lista por modalidad, semillas y editor visual sobre el campo. */

export function useSistemasViewModel() {
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useGestionNavigation();
  const sistemas = useSistemas();
  const { submitting, error, run } = useSubmit();
  const grupos = useMemo(
    () =>
      MODALIDADES.map((m) => ({
        modalidad: m,
        sistemas: (sistemas ?? [])
          .filter((s) => s.modalidad === m)
          .sort((a, b) => compararTexto(a.nombre, b.nombre)),
      })).filter((g) => g.sistemas.length > 0),
    [sistemas],
  );
  const sembrar = useCallback(async () => {
    if (!clubId || !user) return;
    const result = await run(() => sembrarSistemasPredefinidos(clubId, user.uid));
    if (result.ok) {
      showProfileNotification({
        kind: result.value > 0 ? 'success' : 'info',
        messageKey: 'coordinador.sistemas.sembrados',
        params: { count: result.value },
      });
    }
  }, [clubId, run, showProfileNotification, user]);
  return {
    state: { grupos, loading: sistemas === undefined, submitting, error },
    actions: {
      sembrar,
      nuevo: () => navigation.navigate('SistemaEditor', {}),
      editar: (uid: string) => navigation.navigate('SistemaEditor', { sistemaUid: uid }),
    },
  };
}

export function useSistemaEditorViewModel(sistemaUid?: string) {
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const navigation = useGestionNavigation();
  const sistemas = useSistemas();
  const existente = sistemas?.find((s) => s.uid === sistemaUid) ?? null;
  const base = useMemo<SistemaInput>(
    () =>
      existente
        ? {
            nombre: existente.nombre,
            modalidad: existente.modalidad,
            posiciones: existente.posiciones,
          }
        : { nombre: '', modalidad: 'F11', posiciones: posicionesIniciales('F11') },
    [existente],
  );
  const { form, setField } = useDraft<SistemaInput>(base);
  const [seleccion, setSeleccion] = useState<number | null>(null);
  const [errors, setErrors] = useState<FieldErrors<SistemaField>>({});
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const { submitting, error, run } = useSubmit();

  const posiciones = (p: SistemaInput['posiciones']) => {
    setField('posiciones', p);
    setErrors((e) => ({ ...e, posiciones: undefined }));
  };

  const save = useCallback(async () => {
    const validation = validarSistema(form);
    setErrors(validation);
    if (hasErrors(validation) || !clubId || !user) return;
    const datos = {
      nombre: form.nombre.trim(),
      modalidad: form.modalidad,
      num_jugadores: JUGADORES_POR_MODALIDAD[form.modalidad],
      posiciones: form.posiciones,
      predefinido: existente?.predefinido ?? false,
    };
    const result = await run(() => guardarSistema(clubId, sistemaUid ?? null, datos, user.uid));
    if (result.ok) {
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.guardado' });
      navigation.goBack();
    }
  }, [clubId, existente, form, navigation, run, showProfileNotification, sistemaUid, user]);

  const eliminar = useCallback(async () => {
    setConfirmarBorrado(false);
    if (!sistemaUid || !clubId || !user) return;
    const result = await run(() => eliminarSistema(clubId, sistemaUid, user.uid));
    if (result.ok) {
      showProfileNotification({ kind: 'success', messageKey: 'coordinador.eliminado' });
      navigation.goBack();
    }
  }, [clubId, navigation, run, showProfileNotification, sistemaUid, user]);

  return {
    state: {
      form,
      errors,
      formError: error,
      submitting,
      seleccion,
      editando: Boolean(sistemaUid),
      confirmarBorrado,
    },
    actions: {
      setNombre: (nombre: string) => {
        setField('nombre', nombre);
        setErrors((e) => ({ ...e, nombre: undefined }));
      },
      setModalidad: (modalidad: Modalidad) => {
        setField('modalidad', modalidad);
        posiciones(cambiarModalidad(modalidad));
        setSeleccion(null);
      },
      seleccionar: (i: number) => setSeleccion((s) => (s === i ? null : i)),
      moverA: (x: number, y: number) => {
        if (seleccion !== null) posiciones(moverPosicion(form.posiciones, seleccion, x, y));
      },
      desplazar: (dx: number, dy: number) => {
        if (seleccion !== null) {
          posiciones(
            desplazarPosicion(form.posiciones, seleccion, dx * PASO_EDITOR, dy * PASO_EDITOR),
          );
        }
      },
      cambiarPuesto: (posicion: Posicion) => {
        if (seleccion !== null) posiciones(cambiarPuesto(form.posiciones, seleccion, posicion));
      },
      save,
      eliminar,
      pedirBorrado: () => setConfirmarBorrado(true),
      cancelarBorrado: () => setConfirmarBorrado(false),
    },
  };
}
