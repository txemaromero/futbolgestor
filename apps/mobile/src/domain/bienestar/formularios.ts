import type {
  BienestarPost,
  BienestarPre,
  EstadoEntrenamiento,
  EstadoPartido,
  FaseBienestar,
  FaseMenstrual,
  Genero,
  Molestia,
} from '../../models';
import type { FieldErrors } from '../auth/validation';
import { thresholds } from '../config/thresholds';
import type { Intervalo } from '../intervalos';
import { erroresZona, zonaAInput, zonaGuardada, ZONA_VACIA, type ZonaInput } from '../salud/zonas';

/**
 * Formularios de bienestar (§8.6, RF-009): ventanas temporales, valores, validación y cuándo
 * se pregunta por la fase del ciclo menstrual.
 */

const HORA_MS = 3_600_000;

/** Pre: desde 24 h antes hasta el inicio. `[inicio, fin)`. */
export function ventanaPre(evento: Pick<Intervalo, 'inicio'>): Intervalo {
  return {
    inicio: new Date(evento.inicio.getTime() - thresholds.bienestar.ventanaPreHoras * HORA_MS),
    fin: evento.inicio,
  };
}

/** Post: desde el final hasta 24 h después. `[inicio, fin)`. */
export function ventanaPost(evento: Pick<Intervalo, 'fin'>): Intervalo {
  return {
    inicio: evento.fin,
    fin: new Date(evento.fin.getTime() + thresholds.bienestar.ventanaPostHoras * HORA_MS),
  };
}

export function ventana(fase: FaseBienestar, evento: Intervalo): Intervalo {
  return fase === 'pre' ? ventanaPre(evento) : ventanaPost(evento);
}

/**
 * Estado de un formulario para un evento y un jugador:
 * - `cancelado`: el evento se canceló;
 * - `pronto`: aún no se ha abierto la ventana;
 * - `abierto`: dentro de la ventana y sin rellenar;
 * - `editable`: rellenado y dentro de las 24 h de edición;
 * - `enviado`: rellenado y ya no editable;
 * - `cerrado`: la ventana pasó sin rellenarlo.
 */
export type EstadoFormulario =
  'cancelado' | 'pronto' | 'abierto' | 'editable' | 'enviado' | 'cerrado';

export function estadoFormulario(
  fase: FaseBienestar,
  evento: Intervalo & { estado: EstadoEntrenamiento | EstadoPartido },
  registro: { creado_en: Date | null } | null | undefined,
  ahora: Date,
): EstadoFormulario {
  if (registro) {
    const creado = registro.creado_en ?? ahora;
    return ahora.getTime() < creado.getTime() + thresholds.bienestar.edicionHoras * HORA_MS
      ? 'editable'
      : 'enviado';
  }
  if (evento.estado === 'cancelado') return 'cancelado';
  const v = ventana(fase, evento);
  if (ahora.getTime() < v.inicio.getTime()) return 'pronto';
  if (ahora.getTime() < v.fin.getTime()) return 'abierto';
  return 'cerrado';
}

/** Se puede rellenar o editar ahora. */
export function sePuedeRellenar(estado: EstadoFormulario): boolean {
  return estado === 'abierto' || estado === 'editable';
}

/**
 * La fase del ciclo menstrual solo se pregunta si la categoría del equipo es femenina, o
 * mixta y la jugadora lo ha activado en su perfil (§8.6).
 */
export function preguntaFaseMenstrual(
  genero: Genero | null | undefined,
  activadoEnPerfil: boolean,
): boolean {
  return genero === 'femenino' || (genero === 'mixto' && activadoEnPerfil);
}

export const FASES_MENSTRUALES: readonly FaseMenstrual[] = [
  'menstrual',
  'folicular',
  'ovulatoria',
  'lutea',
  'prefiero_no_decir',
];

export const MAX_MOLESTIAS = 20;

// ---------------------------------------------------------------------------------------
// Formulario pre
// ---------------------------------------------------------------------------------------

export interface PreInput {
  calidad_sueno: number | null;
  horas_sueno: string;
  estres: number | null;
  fatiga: number | null;
  dolor_muscular: number | null;
  /** Zona (código de BL-15, `OTRA_ZONA` o vacío), su texto si es «Otra» e intensidad 0..10. */
  molestias: MolestiaInput[];
  fase_menstrual: FaseMenstrual | null;
}

export interface MolestiaInput extends ZonaInput {
  intensidad: number;
}

export const MOLESTIA_NUEVA: MolestiaInput = { ...ZONA_VACIA, intensidad: 5 };

export type PreField = keyof PreInput;

export const PRE_VACIO: PreInput = {
  calidad_sueno: null,
  horas_sueno: '',
  estres: null,
  fatiga: null,
  dolor_muscular: null,
  molestias: [],
  fase_menstrual: null,
};

/** Horas de sueño: número de 0 a 24 (admite coma decimal). `null` si está vacío. */
export function horasDeTexto(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!t) return null;
  return /^\d{1,2}(\.\d)?$/.test(t) ? Number(t) : Number.NaN;
}

export function validarPre(input: PreInput): FieldErrors<PreField> {
  const errors: FieldErrors<PreField> = {};
  for (const k of ['calidad_sueno', 'estres', 'fatiga', 'dolor_muscular'] as const) {
    if (input[k] === null) errors[k] = 'validation.required';
  }
  const horas = horasDeTexto(input.horas_sueno);
  if (horas !== null && !(horas >= 0 && horas <= 24))
    errors.horas_sueno = 'bienestar.errores.horas';
  if (input.molestias.length > MAX_MOLESTIAS) errors.molestias = 'validation.tooLong';
  else if (input.molestias.some((m) => Object.keys(erroresZona(m, true)).length > 0)) {
    errors.molestias = 'bienestar.errores.zona';
  }
  return errors;
}

type DatosPre = Pick<
  BienestarPre,
  'calidad_sueno' | 'horas_sueno' | 'estres' | 'fatiga' | 'dolor_muscular' | 'molestias'
>;

/** Datos que se guardan (sin los opcionales vacíos). Llamar tras validar. */
export function datosPre(input: PreInput): DatosPre {
  const horas = horasDeTexto(input.horas_sueno);
  const molestias: Molestia[] = input.molestias.map((m) => ({
    zona: zonaGuardada(m) ?? '',
    intensidad: m.intensidad,
  }));
  return {
    calidad_sueno: input.calidad_sueno ?? 0,
    estres: input.estres ?? 0,
    fatiga: input.fatiga ?? 0,
    dolor_muscular: input.dolor_muscular ?? 0,
    ...(horas !== null ? { horas_sueno: horas } : {}),
    ...(molestias.length > 0 ? { molestias } : {}),
  };
}

export function preAInput(pre: BienestarPre, fase: FaseMenstrual | null): PreInput {
  return {
    calidad_sueno: pre.calidad_sueno,
    horas_sueno:
      pre.horas_sueno === undefined || pre.horas_sueno === null ? '' : String(pre.horas_sueno),
    estres: pre.estres,
    fatiga: pre.fatiga,
    dolor_muscular: pre.dolor_muscular,
    molestias: (pre.molestias ?? []).map((m) => ({
      ...zonaAInput(m.zona),
      intensidad: m.intensidad,
    })),
    fase_menstrual: fase,
  };
}

// ---------------------------------------------------------------------------------------
// Formulario post
// ---------------------------------------------------------------------------------------

export interface PostInput {
  rpe: number | null;
  duracion_min: string;
  recuperacion_percibida: number | null;
  comentario: string;
}

export type PostField = keyof PostInput;

/** Duración por defecto: la del evento (en un partido, partes × minutos). */
export function duracionPorDefecto(
  evento: Intervalo & { configuracion?: { partes: number; minutos_por_parte: number } },
): number {
  if (evento.configuracion)
    return evento.configuracion.partes * evento.configuracion.minutos_por_parte;
  return Math.max(1, Math.round((evento.fin.getTime() - evento.inicio.getTime()) / 60_000));
}

export function postVacio(duracion: number): PostInput {
  return {
    rpe: null,
    duracion_min: String(duracion),
    recuperacion_percibida: null,
    comentario: '',
  };
}

export function validarPost(input: PostInput): FieldErrors<PostField> {
  const errors: FieldErrors<PostField> = {};
  if (input.rpe === null) errors.rpe = 'validation.required';
  const d = input.duracion_min.trim();
  if (!/^\d+$/.test(d) || Number(d) < 1 || Number(d) > 300) {
    errors.duracion_min = 'bienestar.errores.duracion';
  }
  if (input.comentario.trim().length > 1000) errors.comentario = 'validation.tooLong';
  return errors;
}

type DatosPost = Pick<
  BienestarPost,
  'rpe' | 'duracion_min' | 'recuperacion_percibida' | 'comentario'
>;

export function datosPost(input: PostInput): DatosPost {
  const comentario = input.comentario.trim();
  return {
    rpe: input.rpe ?? 0,
    duracion_min: Number(input.duracion_min.trim()),
    ...(input.recuperacion_percibida !== null
      ? { recuperacion_percibida: input.recuperacion_percibida }
      : {}),
    ...(comentario ? { comentario } : {}),
  };
}

export function postAInput(post: BienestarPost): PostInput {
  return {
    rpe: post.rpe,
    duracion_min: String(post.duracion_min),
    recuperacion_percibida: post.recuperacion_percibida ?? null,
    comentario: post.comentario ?? '',
  };
}

/** ID determinista del formulario (§5): `${eventoUid}_${jugadorUid}_${fase}`. */
export { bienestarId } from '../ids';
