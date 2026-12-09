import type { EntradaAlineacion, Posicion, PosicionSistema } from '../../models';

/**
 * Alineación del partido (`LineupEditor`, §8.7). Los titulares ocupan los puestos del sistema
 * táctico: su `orden` es el índice del puesto en `sistema.posiciones`. Los reservas forman el
 * banquillo (por orden de llegada). Los disponibles son los convocados presentes que no están
 * en la alineación. Cada sección se muestra ordenada por dorsal.
 */
export interface CandidatoAlineacion {
  jugador_uid: string;
  nombre: string;
  /** Dorsal habitual (ficha de la persona). */
  dorsal: number | null;
  posicion_habitual?: Posicion | null;
}

export type SeccionAlineacion = 'titulares' | 'reservas' | 'disponibles';

export interface FilaAlineacion {
  jugador_uid: string;
  nombre: string;
  dorsal: number | null;
  seccion: SeccionAlineacion;
  /** Puesto (titulares) o posición habitual. */
  posicion: Posicion | null;
  /** Índice del puesto en el sistema (solo titulares). */
  puesto: number | null;
  /** Está en la alineación pero el pase de lista lo marcó ausente. */
  ausente: boolean;
}

/** Por dorsal ascendente; sin dorsal, al final y por nombre. */
export function compararPorDorsal(
  a: Pick<FilaAlineacion, 'dorsal' | 'nombre'>,
  b: Pick<FilaAlineacion, 'dorsal' | 'nombre'>,
): number {
  const da = a.dorsal ?? Number.MAX_SAFE_INTEGER;
  const db = b.dorsal ?? Number.MAX_SAFE_INTEGER;
  return da - db || a.nombre.localeCompare(b.nombre);
}

export function seccionesAlineacion(
  alineacion: readonly EntradaAlineacion[],
  candidatos: readonly CandidatoAlineacion[],
  ausentes: ReadonlySet<string> = new Set(),
): Record<SeccionAlineacion, FilaAlineacion[]> {
  const porUid = new Map(candidatos.map((c) => [c.jugador_uid, c]));
  const enAlineacion = new Set(alineacion.map((a) => a.jugador_uid));
  const fila = (a: EntradaAlineacion): FilaAlineacion => ({
    jugador_uid: a.jugador_uid,
    nombre: porUid.get(a.jugador_uid)?.nombre ?? a.jugador_uid,
    dorsal: a.numero_camiseta,
    seccion: a.es_titular ? 'titulares' : 'reservas',
    posicion: a.posicion,
    puesto: a.es_titular ? a.orden : null,
    ausente: ausentes.has(a.jugador_uid),
  });
  return {
    titulares: alineacion
      .filter((a) => a.es_titular)
      .map(fila)
      .sort(compararPorDorsal),
    reservas: alineacion
      .filter((a) => !a.es_titular)
      .map(fila)
      .sort(compararPorDorsal),
    disponibles: candidatos
      .filter((c) => !enAlineacion.has(c.jugador_uid) && !ausentes.has(c.jugador_uid))
      .map((c) => ({
        jugador_uid: c.jugador_uid,
        nombre: c.nombre,
        dorsal: c.dorsal,
        seccion: 'disponibles' as const,
        posicion: c.posicion_habitual ?? null,
        puesto: null,
        ausente: false,
      }))
      .sort(compararPorDorsal),
  };
}

export function titulares(alineacion: readonly EntradaAlineacion[]): number {
  return alineacion.filter((a) => a.es_titular).length;
}

/** Jugador en un puesto del sistema, o `undefined` si está libre. */
export function enPuesto(
  alineacion: readonly EntradaAlineacion[],
  puesto: number,
): EntradaAlineacion | undefined {
  return alineacion.find((a) => a.es_titular && a.orden === puesto);
}

export function primerPuestoLibre(
  alineacion: readonly EntradaAlineacion[],
  numPuestos: number,
): number | null {
  for (let i = 0; i < numPuestos; i++) if (!enPuesto(alineacion, i)) return i;
  return null;
}

/** Renumera el banquillo (0, 1, 2…) conservando su orden. */
function ordenarBanquillo(alineacion: EntradaAlineacion[]): EntradaAlineacion[] {
  let n = 0;
  const banquillo = alineacion
    .filter((a) => !a.es_titular)
    .sort((a, b) => a.orden - b.orden)
    .map((a) => ({ ...a, orden: n++ }));
  return [...alineacion.filter((a) => a.es_titular), ...banquillo];
}

const POSICION_POR_DEFECTO: Posicion = 'mediocentro';

/**
 * Pone a un jugador en un puesto del sistema. Si el puesto estaba ocupado, intercambia: el
 * ocupante pasa a donde estaba el jugador (otro puesto, el banquillo o los disponibles).
 */
export function asignarPuesto(
  alineacion: readonly EntradaAlineacion[],
  candidato: CandidatoAlineacion,
  puesto: number,
  posiciones: readonly PosicionSistema[],
): EntradaAlineacion[] {
  const posicion = posiciones[puesto]?.posicion ?? POSICION_POR_DEFECTO;
  const actual = alineacion.find((a) => a.jugador_uid === candidato.jugador_uid);
  const ocupante = enPuesto(alineacion, puesto);
  if (ocupante?.jugador_uid === candidato.jugador_uid) return [...alineacion];

  let resto = alineacion.filter(
    (a) => a.jugador_uid !== candidato.jugador_uid && a.jugador_uid !== ocupante?.jugador_uid,
  );
  if (ocupante && actual) {
    const destino: EntradaAlineacion = actual.es_titular
      ? {
          ...ocupante,
          orden: actual.orden,
          posicion: posiciones[actual.orden]?.posicion ?? ocupante.posicion,
        }
      : { ...ocupante, es_titular: false, orden: actual.orden };
    resto = [...resto, destino];
  }
  const entrada: EntradaAlineacion = {
    jugador_uid: candidato.jugador_uid,
    numero_camiseta: actual?.numero_camiseta ?? candidato.dorsal ?? 0,
    posicion,
    es_titular: true,
    orden: puesto,
  };
  return ordenarBanquillo([...resto, entrada]);
}

/** Al banquillo (al final). Si era titular, su puesto queda libre. */
export function aReservas(
  alineacion: readonly EntradaAlineacion[],
  candidato: CandidatoAlineacion,
): EntradaAlineacion[] {
  const actual = alineacion.find((a) => a.jugador_uid === candidato.jugador_uid);
  if (actual && !actual.es_titular) return [...alineacion];
  const banquillo = alineacion.filter((a) => !a.es_titular).length;
  return ordenarBanquillo([
    ...alineacion.filter((a) => a.jugador_uid !== candidato.jugador_uid),
    {
      jugador_uid: candidato.jugador_uid,
      numero_camiseta: actual?.numero_camiseta ?? candidato.dorsal ?? 0,
      posicion: candidato.posicion_habitual ?? actual?.posicion ?? POSICION_POR_DEFECTO,
      es_titular: false,
      orden: banquillo + 1000,
    },
  ]);
}

/** Vuelve a los disponibles. */
export function quitar(
  alineacion: readonly EntradaAlineacion[],
  jugadorUid: string,
): EntradaAlineacion[] {
  return ordenarBanquillo(alineacion.filter((a) => a.jugador_uid !== jugadorUid));
}

/** Dorsal del partido (por defecto, el habitual). */
export function cambiarDorsal(
  alineacion: readonly EntradaAlineacion[],
  jugadorUid: string,
  dorsal: number,
): EntradaAlineacion[] {
  return alineacion.map((a) =>
    a.jugador_uid === jugadorUid ? { ...a, numero_camiseta: dorsal } : a,
  );
}

/**
 * Otro sistema táctico: los titulares conservan su puesto (por índice) con la posición del
 * nuevo sistema; los que no caben pasan al banquillo.
 */
export function aplicarSistema(
  alineacion: readonly EntradaAlineacion[],
  posiciones: readonly PosicionSistema[],
): EntradaAlineacion[] {
  return ordenarBanquillo(
    alineacion.map((a) => {
      if (!a.es_titular) return a;
      const p = posiciones[a.orden];
      return p
        ? { ...a, posicion: p.posicion }
        : { ...a, es_titular: false, orden: 1000 + a.orden };
    }),
  );
}

export function dorsalesDuplicados(alineacion: readonly EntradaAlineacion[]): Set<number> {
  const vistos = new Set<number>();
  const duplicados = new Set<number>();
  for (const a of alineacion) {
    if (vistos.has(a.numero_camiseta)) duplicados.add(a.numero_camiseta);
    vistos.add(a.numero_camiseta);
  }
  return duplicados;
}

export const DORSAL_MIN = 1;
export const DORSAL_MAX = 99;

export type ErrorAlineacion = 'dorsalesDuplicados' | 'dorsalInvalido' | 'demasiadosTitulares';

export function validarAlineacion(
  alineacion: readonly EntradaAlineacion[],
  numPuestos: number,
): ErrorAlineacion | null {
  if (alineacion.some((a) => a.numero_camiseta < DORSAL_MIN || a.numero_camiseta > DORSAL_MAX)) {
    return 'dorsalInvalido';
  }
  if (dorsalesDuplicados(alineacion).size > 0) return 'dorsalesDuplicados';
  if (titulares(alineacion) > numPuestos) return 'demasiadosTitulares';
  return null;
}

/**
 * Puesto más cercano a un punto del campo (coordenadas normalizadas 0..1), dentro del radio.
 * Es el destino de un jugador arrastrado y soltado sobre el campo.
 */
export function puestoMasCercano(
  x: number,
  y: number,
  posiciones: readonly Pick<PosicionSistema, 'x' | 'y'>[],
  radio = 0.15,
): number | null {
  let mejor: number | null = null;
  let distancia = radio;
  posiciones.forEach((p, i) => {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= distancia) {
      mejor = i;
      distancia = d;
    }
  });
  return mejor;
}
