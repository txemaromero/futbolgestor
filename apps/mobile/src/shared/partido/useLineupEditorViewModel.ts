import { useState } from 'react';
import { useAnimatedValue, type LayoutRectangle } from 'react-native';

import { useAuth } from '../../contexts/AuthContext';
import { useClub } from '../../contexts/ClubContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  aplicarSistema,
  aReservas,
  asignarPuesto,
  cambiarDorsal,
  enPuesto,
  primerPuestoLibre,
  puestoMasCercano,
  quitar,
  seccionesAlineacion,
  titulares,
  validarAlineacion,
  type CandidatoAlineacion,
  type ErrorAlineacion,
} from '../../domain/partido/alineacion';
import { useI18n } from '../../i18n';
import type { EntradaAlineacion, SistemaJuego } from '../../models';
import { guardarPreparacion } from '../../services/partido.service';
import { PITCH_RATIO, type PitchMarker } from '../../ui/components';
import { useSubmit } from '../hooks/useSubmit';

export interface LineupEditorParams {
  partidoUid: string;
  alineacion: readonly EntradaAlineacion[];
  sistemaUid: string | null;
  /** Sistemas de la modalidad del equipo. */
  sistemas: readonly SistemaJuego[];
  /** Convocados (con su dorsal habitual). */
  candidatos: readonly CandidatoAlineacion[];
  /** Ausentes o justificados en el pase de lista. */
  ausentes: ReadonlySet<string>;
  /** Titulares de la modalidad. */
  requeridos: number;
  onCerrar: () => void;
}

type ErrorEditor = ErrorAlineacion | 'sinPuestoLibre';

interface Layout {
  ancho: number;
  bancoY: number;
  chips: Record<string, LayoutRectangle>;
}

interface Arrastre {
  uid: string;
  x0: number;
  y0: number;
}

/**
 * Editor de alineación (§8.7, `LineupEditor`): sistema táctico, puestos del campo, secciones
 * Titulares / Reservas / Disponibles ordenadas por dorsal, dorsal por partido y validación.
 * Los jugadores se colocan arrastrándolos al campo o con los botones de cada fila. Los del campo
 * también se arrastran: a otro puesto (se intercambian) o al banquillo (a reservas, BL-18).
 */
export function useLineupEditorViewModel(p: LineupEditorParams) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { clubId } = useClub();
  const { showProfileNotification } = useNotifications();
  const submit = useSubmit();
  const [alineacion, setAlineacion] = useState<EntradaAlineacion[]>(() => [...p.alineacion]);
  const [sistemaUid, setSistemaUid] = useState<string | null>(
    () => p.sistemaUid ?? p.sistemas[0]?.uid ?? null,
  );
  const [puestoSel, setPuestoSel] = useState<number | null>(null);
  const [error, setError] = useState<ErrorEditor | null>(null);
  const [layout, setLayout] = useState<Layout>({ ancho: 300, bancoY: 0, chips: {} });
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const [arrastrePuesto, setArrastrePuesto] = useState<number | null>(null);
  const dx = useAnimatedValue(0);
  const dy = useAnimatedValue(0);

  const sistema = p.sistemas.find((s) => s.uid === sistemaUid) ?? null;
  const posiciones = sistema?.posiciones ?? [];
  const numPuestos = posiciones.length || p.requeridos;
  const secciones = seccionesAlineacion(alineacion, p.candidatos, p.ausentes);
  const porUid = new Map(p.candidatos.map((c) => [c.jugador_uid, c]));
  const candidato = (uid: string): CandidatoAlineacion =>
    porUid.get(uid) ?? { jugador_uid: uid, nombre: uid, dorsal: null };

  const cambiar = (nueva: EntradaAlineacion[]) => {
    setAlineacion(nueva);
    setError(null);
  };

  const marcadores: PitchMarker[] = posiciones.map((pos, i) => {
    const j = enPuesto(alineacion, i);
    const puesto = t(`coordinador.posiciones.${pos.posicion}`);
    return {
      key: `puesto-${i}`,
      x: pos.x,
      y: pos.y,
      label: j ? String(j.numero_camiseta) : t(`coordinador.posicionesCortas.${pos.posicion}`),
      accessibilityLabel: j
        ? t('partido.alineacion.puestoOcupado', { puesto, nombre: candidato(j.jugador_uid).nombre })
        : t('partido.alineacion.puestoLibre', { puesto }),
      selected: puestoSel === i,
    };
  });

  const soltar = (uid: string, pageX: number, pageY: number) => {
    const inicio = arrastre;
    const chip = layout.chips[uid];
    setArrastre(null);
    dx.setValue(0);
    dy.setValue(0);
    if (!inicio || inicio.uid !== uid || !chip) return;
    const alto = layout.ancho * PITCH_RATIO;
    const x = chip.x + chip.width / 2 + (pageX - inicio.x0);
    const y = layout.bancoY + chip.y + chip.height / 2 + (pageY - inicio.y0);
    const puesto =
      y >= 0 && y <= alto ? puestoMasCercano(x / layout.ancho, y / alto, posiciones) : null;
    if (puesto !== null) {
      cambiar(asignarPuesto(alineacion, candidato(uid), puesto, posiciones));
      setPuestoSel(null);
    }
  };

  /**
   * Suelta un titular arrastrado desde su puesto (BL-18): en otro puesto, se intercambia con su
   * ocupante (o lo ocupa si está libre); debajo del campo, en el banquillo, pasa a reservas.
   * Fuera de todo, o en su propio puesto, no cambia nada.
   */
  const soltarPuesto = (indice: number, x: number, y: number) => {
    setArrastrePuesto(null);
    const origen = enPuesto(alineacion, indice);
    if (!origen) return;
    if (y > 1) {
      cambiar(aReservas(alineacion, candidato(origen.jugador_uid)));
      setPuestoSel(null);
      return;
    }
    const destino = y >= 0 ? puestoMasCercano(x, y, posiciones) : null;
    if (destino === null || destino === indice) return;
    cambiar(asignarPuesto(alineacion, candidato(origen.jugador_uid), destino, posiciones));
    setPuestoSel(null);
  };

  const guardar = async () => {
    const e = validarAlineacion(alineacion, numPuestos);
    setError(e);
    if (e || !clubId || !user) return;
    const r = await submit.run(() =>
      guardarPreparacion(clubId, user.uid, p.partidoUid, {
        alineacion,
        sistema_juego_uid: sistemaUid,
      }),
    );
    if (r.ok) {
      showProfileNotification({ kind: 'success', messageKey: 'partido.alineacion.guardada' });
      p.onCerrar();
    }
  };

  return {
    state: {
      sistemas: p.sistemas.map((s) => ({ value: s.uid, label: s.nombre })),
      sistemaUid,
      marcadores,
      contador: t('partido.alineacion.contador', {
        n: titulares(alineacion),
        total: numPuestos,
      }),
      completa: titulares(alineacion) === numPuestos,
      secciones,
      /** En el banquillo para arrastrar: reservas y disponibles. */
      banquillo: [...secciones.reservas, ...secciones.disponibles],
      puestoSel,
      error,
      arrastrando: arrastre?.uid ?? null,
      /** Puesto del campo que se está arrastrando (BL-18). */
      arrastrandoPuesto: arrastrePuesto,
      desplazamiento: { dx, dy },
      submitting: submit.submitting,
      errorGuardar: submit.error,
    },
    actions: {
      elegirSistema: (uid: string | null) => {
        const nuevo = p.sistemas.find((s) => s.uid === uid);
        if (!nuevo) return;
        setSistemaUid(nuevo.uid);
        cambiar(aplicarSistema(alineacion, nuevo.posiciones));
      },
      tocarPuesto: (i: number) => {
        if (puestoSel === null || puestoSel === i) {
          setPuestoSel(puestoSel === i ? null : i);
          return;
        }
        const origen = enPuesto(alineacion, puestoSel);
        if (origen) {
          cambiar(asignarPuesto(alineacion, candidato(origen.jugador_uid), i, posiciones));
          setPuestoSel(null);
        } else {
          setPuestoSel(i);
        }
      },
      titular: (uid: string) => {
        const puesto = puestoSel ?? primerPuestoLibre(alineacion, numPuestos);
        if (puesto === null) {
          setError('sinPuestoLibre');
          return;
        }
        cambiar(asignarPuesto(alineacion, candidato(uid), puesto, posiciones));
        setPuestoSel(null);
      },
      reserva: (uid: string) => cambiar(aReservas(alineacion, candidato(uid))),
      quitar: (uid: string) => cambiar(quitar(alineacion, uid)),
      dorsal: (uid: string, texto: string) => {
        const n = Number.parseInt(texto.replace(/\D/g, '').slice(0, 2), 10);
        cambiar(cambiarDorsal(alineacion, uid, Number.isNaN(n) ? 0 : n));
      },
      layoutCampo: (l: LayoutRectangle) => setLayout((x) => ({ ...x, ancho: l.width })),
      layoutBanco: (l: LayoutRectangle) => setLayout((x) => ({ ...x, bancoY: l.y })),
      layoutChip: (uid: string, l: LayoutRectangle) =>
        setLayout((x) => ({ ...x, chips: { ...x.chips, [uid]: l } })),
      inicioArrastre: (uid: string, pageX: number, pageY: number) =>
        setArrastre({ uid, x0: pageX, y0: pageY }),
      moverArrastre: (pageX: number, pageY: number) => {
        if (!arrastre) return;
        dx.setValue(pageX - arrastre.x0);
        dy.setValue(pageY - arrastre.y0);
      },
      soltar,
      /** Solo se arrastran los puestos ocupados. */
      puedeArrastrarPuesto: (i: number) => Boolean(enPuesto(alineacion, i)),
      arrastrePuesto: setArrastrePuesto,
      soltarPuesto,
      cancelarArrastre: () => {
        setArrastre(null);
        dx.setValue(0);
        dy.setValue(0);
      },
      guardar,
      cerrar: p.onCerrar,
    },
  };
}
