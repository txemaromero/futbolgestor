import type { Division, Equipo, NewEntity, Temporada } from '../../models';
import type { FieldErrors } from '../auth/validation';
import { AppError } from '../errors';

/**
 * Temporadas (§8.2): validación, propuesta de la siguiente, activación (solo una activa) y
 * plan del asistente «Copiar estructura a nueva temporada».
 */

const NOMBRE_RE = /^(\d{4})\/(\d{2})$/;

/** «2025/26» → «2025-26». El slug es también el ID del documento (único por club). */
export function slugTemporada(nombre: string): string {
  return nombre
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Formato «AAAA/AA» con años consecutivos (2025/26). */
export function nombreTemporadaValido(nombre: string): boolean {
  const m = NOMBRE_RE.exec(nombre.trim());
  if (!m) return false;
  return (Number(m[1]) + 1) % 100 === Number(m[2]);
}

export function nombreTemporada(anioInicio: number): string {
  return `${anioInicio}/${String((anioInicio + 1) % 100).padStart(2, '0')}`;
}

export interface TemporadaInput {
  nombre: string;
  fecha_inicio: Date | null;
  fecha_fin: Date | null;
}

export type TemporadaField = keyof TemporadaInput;

export function validarTemporada(
  input: TemporadaInput,
  existentes: readonly Pick<Temporada, 'uid' | 'slug' | 'eliminado_en'>[],
  editandoUid?: string,
): FieldErrors<TemporadaField> {
  const errors: FieldErrors<TemporadaField> = {};
  const nombre = input.nombre.trim();
  if (!nombre) errors.nombre = 'validation.required';
  else if (!nombreTemporadaValido(nombre)) errors.nombre = 'coordinador.temporadas.errors.nombre';
  else if (
    existentes.some(
      (t) => !t.eliminado_en && t.uid !== editandoUid && t.slug === slugTemporada(nombre),
    )
  ) {
    errors.nombre = 'coordinador.temporadas.errors.duplicada';
  }
  if (!input.fecha_inicio) errors.fecha_inicio = 'validation.required';
  if (!input.fecha_fin) errors.fecha_fin = 'validation.required';
  else if (input.fecha_inicio && input.fecha_fin <= input.fecha_inicio) {
    errors.fecha_fin = 'coordinador.temporadas.errors.fechas';
  }
  return errors;
}

/**
 * Propuesta para una temporada nueva: la siguiente a la más reciente o, si no hay ninguna,
 * la que está en curso (de julio a junio).
 */
export function sugerirTemporada(
  existentes: readonly Pick<Temporada, 'fecha_inicio' | 'eliminado_en'>[],
  hoy: Date,
): { nombre: string; fecha_inicio: Date; fecha_fin: Date } {
  const vigentes = existentes.filter((t) => !t.eliminado_en);
  const anio =
    vigentes.length > 0
      ? Math.max(...vigentes.map((t) => t.fecha_inicio.getFullYear())) + 1
      : hoy.getMonth() >= 6
        ? hoy.getFullYear()
        : hoy.getFullYear() - 1;
  return {
    nombre: nombreTemporada(anio),
    fecha_inicio: new Date(anio, 6, 1),
    fecha_fin: new Date(anio + 1, 5, 30),
  };
}

/** Más recientes primero. */
export function ordenarTemporadas<T extends Pick<Temporada, 'fecha_inicio'>>(
  lista: readonly T[],
): T[] {
  return [...lista].sort((a, b) => b.fecha_inicio.getTime() - a.fecha_inicio.getTime());
}

/** Temporada inmediatamente anterior (por fecha de inicio). */
export function temporadaAnterior<
  T extends Pick<Temporada, 'uid' | 'fecha_inicio' | 'eliminado_en'>,
>(temporadas: readonly T[], actual: Pick<Temporada, 'uid' | 'fecha_inicio'>): T | null {
  return (
    ordenarTemporadas(
      temporadas.filter(
        (t) => !t.eliminado_en && t.uid !== actual.uid && t.fecha_inicio < actual.fecha_inicio,
      ),
    )[0] ?? null
  );
}

/** Al cerrar una temporada pasa a solo lectura (§8.2). */
export function esEditable(t: Pick<Temporada, 'estado'> | null | undefined): boolean {
  return t?.estado === 'abierta';
}

/**
 * Activar una temporada desactiva las demás (§8.2). Una temporada cerrada no se puede activar.
 */
export function planActivacion(
  temporadas: readonly Pick<Temporada, 'uid' | 'es_activa' | 'estado' | 'eliminado_en'>[],
  uid: string,
): { activar: string; desactivar: string[] } {
  const objetivo = temporadas.find((t) => t.uid === uid && !t.eliminado_en);
  if (!objetivo) throw new AppError('not-found', 'errors.notFound');
  if (objetivo.estado === 'cerrada') {
    throw new AppError('invalid-data', 'coordinador.temporadas.errors.cerrada');
  }
  return {
    activar: uid,
    desactivar: temporadas.filter((t) => t.uid !== uid && t.es_activa).map((t) => t.uid),
  };
}

// ---------------------------------------------------------------------------------------
// Copiar estructura (divisiones y equipos con su staff, sin jugadores)
// ---------------------------------------------------------------------------------------

/** ID determinista de la copia: repetir el asistente no duplica nada (§5 idempotencia). */
export function idCopia(destinoUid: string, origenUid: string): string {
  return `${destinoUid}--${origenUid}`;
}

export interface PlanCopiaEstructura {
  divisiones: { id: string; data: NewEntity<Division> }[];
  equipos: { id: string; data: NewEntity<Equipo> }[];
  /** Elementos que ya existían en el destino (copias anteriores). */
  omitidos: number;
}

export function validarCopia(
  origen: Pick<Temporada, 'uid'> | null,
  destino: Pick<Temporada, 'uid' | 'estado'> | null,
): 'misma' | 'cerrada' | null {
  if (!origen || !destino) return null;
  if (origen.uid === destino.uid) return 'misma';
  if (destino.estado === 'cerrada') return 'cerrada';
  return null;
}

export function planCopiaEstructura(params: {
  origen: { divisiones: readonly Division[]; equipos: readonly Equipo[] };
  destinoUid: string;
  existentes: { divisiones: readonly { uid: string }[]; equipos: readonly { uid: string }[] };
  incluirStaff?: boolean;
}): PlanCopiaEstructura {
  const { origen, destinoUid, existentes, incluirStaff = true } = params;
  const yaDivisiones = new Set(existentes.divisiones.map((d) => d.uid));
  const yaEquipos = new Set(existentes.equipos.map((e) => e.uid));
  const vigentesDiv = origen.divisiones.filter((d) => !d.eliminado_en);
  const vigentesEq = origen.equipos.filter((e) => !e.eliminado_en);
  const divisionCopiada = new Set(vigentesDiv.map((d) => d.uid));

  const divisiones = vigentesDiv
    .map((d) => ({
      id: idCopia(destinoUid, d.uid),
      data: {
        temporada_uid: destinoUid,
        categoria_uid: d.categoria_uid,
        nombre: d.nombre,
        nivel: d.nivel,
        es_activa: d.es_activa,
      },
    }))
    .filter((d) => !yaDivisiones.has(d.id));

  const equipos = vigentesEq
    .map((e) => ({
      id: idCopia(destinoUid, e.uid),
      data: {
        temporada_uid: destinoUid,
        categoria_uid: e.categoria_uid,
        division_uid:
          e.division_uid && divisionCopiada.has(e.division_uid)
            ? idCopia(destinoUid, e.division_uid)
            : undefined,
        nombre: e.nombre,
        entrenador_principal_uid: incluirStaff ? e.entrenador_principal_uid : undefined,
        entrenadores_uids: incluirStaff ? [...e.entrenadores_uids] : [],
        ayudantes_uids: incluirStaff ? [...e.ayudantes_uids] : [],
        jugadores_uids: [],
        max_jugadores: e.max_jugadores,
        sistema_juego_uid: e.sistema_juego_uid,
        es_activo: e.es_activo,
      },
    }))
    .filter((e) => !yaEquipos.has(e.id));

  return {
    divisiones,
    equipos,
    omitidos: vigentesDiv.length - divisiones.length + (vigentesEq.length - equipos.length),
  };
}
