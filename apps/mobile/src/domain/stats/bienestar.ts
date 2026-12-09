import type { BienestarPost, BienestarPre } from '../../models';
import { thresholds } from '../config/thresholds';

/**
 * Bienestar y carga (§9.2): índice Hooper, carga de sesión (sRPE), ACWR, carga muscular,
 * riesgo de lesión y alertas deportivas. Funciones puras con los umbrales de
 * `config/thresholds.ts`.
 */

const DIA_MS = 86_400_000;

export type Semaforo = 'bueno' | 'moderado' | 'alto';
export type NivelRiesgo = 'bajo' | 'moderado' | 'alto';
export type NivelAcwr = 'baja' | 'optimo' | 'precaucion' | 'alto';

type PreHooper = Pick<BienestarPre, 'calidad_sueno' | 'estres' | 'fatiga' | 'dolor_muscular'>;

/** Hooper = (10 − calidad del sueño) + estrés + fatiga + dolor muscular (0–40). */
export function hooper(pre: PreHooper): number {
  return 10 - pre.calidad_sueno + pre.estres + pre.fatiga + pre.dolor_muscular;
}

/** ≤ 12 bueno · 13–20 moderado · > 20 alto. */
export function semaforoHooper(indice: number): Semaforo {
  if (indice <= thresholds.bienestar.hooperBueno) return 'bueno';
  if (indice <= thresholds.bienestar.hooperModerado) return 'moderado';
  return 'alto';
}

/** Último registro pre (por fecha) de una lista. */
export function ultimoPre<T extends Pick<BienestarPre, 'fecha'>>(pres: readonly T[]): T | null {
  return [...pres].sort((a, b) => b.fecha.getTime() - a.fecha.getTime())[0] ?? null;
}

/** Carga de sesión (sRPE) = RPE × duración en minutos. */
export function cargaSesion(post: Pick<BienestarPost, 'rpe' | 'duracion_min'>): number {
  return post.rpe * post.duracion_min;
}

export interface Acwr {
  aguda: number;
  cronica: number;
  /** `null` si la crónica es 0 («Sin datos suficientes»). */
  ratio: number | null;
}

/**
 * ACWR = carga aguda (suma de 7 días) / carga crónica (suma de 28 días ÷ 4). Cuenta las
 * sesiones con fecha en `(ahora − N días, ahora]`.
 */
export function acwr(
  posts: readonly Pick<BienestarPost, 'rpe' | 'duracion_min' | 'fecha'>[],
  ahora: Date,
): Acwr {
  const suma = (dias: number) =>
    posts
      .filter((p) => {
        const t = p.fecha.getTime();
        return t <= ahora.getTime() && t > ahora.getTime() - dias * DIA_MS;
      })
      .reduce((total, p) => total + cargaSesion(p), 0);
  const aguda = suma(thresholds.carga.diasAguda);
  const cronica = suma(thresholds.carga.diasCronica) / (thresholds.carga.diasCronica / 7);
  return { aguda, cronica, ratio: cronica > 0 ? aguda / cronica : null };
}

/** < 0.8 baja · 0.8–1.3 óptimo · 1.3–1.5 precaución · > 1.5 alto. */
export function nivelAcwr(ratio: number): NivelAcwr {
  if (ratio < thresholds.carga.acwrBajo) return 'baja';
  if (ratio <= thresholds.carga.acwrOptimo) return 'optimo';
  if (ratio <= thresholds.carga.acwrPrecaucion) return 'precaucion';
  return 'alto';
}

/** Fuera de 0.8–1.3 se muestra «Fuera de rango». */
export function acwrFueraDeRango(ratio: number): boolean {
  return ratio < thresholds.carga.acwrBajo || ratio > thresholds.carga.acwrOptimo;
}

/** Carga muscular = media de `dolor_muscular` en los últimos 5 registros pre. `null` sin datos. */
export function cargaMuscular(
  pres: readonly Pick<BienestarPre, 'dolor_muscular' | 'fecha'>[],
): number | null {
  const ultimos = [...pres]
    .sort((a, b) => b.fecha.getTime() - a.fecha.getTime())
    .slice(0, thresholds.bienestar.registrosCargaMuscular);
  if (ultimos.length === 0) return null;
  return ultimos.reduce((t, p) => t + p.dolor_muscular, 0) / ultimos.length;
}

const ORDEN_RIESGO: Record<NivelRiesgo, number> = { bajo: 0, moderado: 1, alto: 2 };

/** Riesgo por ACWR: la carga baja no es riesgo de lesión (es la alerta de desentrenamiento). */
export function riesgoPorAcwr(nivel: NivelAcwr | null): NivelRiesgo {
  if (nivel === 'precaucion') return 'moderado';
  if (nivel === 'alto') return 'alto';
  return 'bajo';
}

export function riesgoPorHooper(semaforo: Semaforo | null): NivelRiesgo {
  if (semaforo === 'moderado') return 'moderado';
  if (semaforo === 'alto') return 'alto';
  return 'bajo';
}

/**
 * Riesgo de lesión = el máximo entre el nivel por ACWR, el nivel por Hooper y «alto» si hay
 * una lesión activa (§9.2).
 */
export function riesgoLesion(params: {
  acwr: NivelAcwr | null;
  hooper: Semaforo | null;
  lesionActiva: boolean;
}): NivelRiesgo {
  const niveles: NivelRiesgo[] = [
    riesgoPorAcwr(params.acwr),
    riesgoPorHooper(params.hooper),
    params.lesionActiva ? 'alto' : 'bajo',
  ];
  return niveles.reduce((max, n) => (ORDEN_RIESGO[n] > ORDEN_RIESGO[max] ? n : max), 'bajo');
}

export type TipoAlerta =
  | 'carga_baja'
  | 'riesgo_lesion'
  | 'hooper_alto'
  | 'asistencia_baja'
  | 'formularios_pendientes'
  /** La misma zona en varios formularios previos en pocos días (BL-25). */
  | 'molestias_repetidas';

/** Alertas deportivas de un jugador (§9.2). Los datos que falten no generan alerta. */
export function alertasJugador(params: {
  acwr?: Acwr | null;
  riesgo?: NivelRiesgo | null;
  hooper?: Semaforo | null;
  /** Asistencia de los últimos 30 días (0–1). */
  asistencia30d?: number | null;
  formulariosPendientes?: number;
  /** Zonas con molestias repetidas (`molestiasRepetidas`). */
  molestiasRepetidas?: number;
}): TipoAlerta[] {
  const alertas: TipoAlerta[] = [];
  const a = params.acwr;
  if (a && a.cronica > 0 && a.aguda < thresholds.carga.acwrBajo * a.cronica) {
    alertas.push('carga_baja');
  }
  if (params.riesgo === 'moderado' || params.riesgo === 'alto') alertas.push('riesgo_lesion');
  if (params.hooper === 'alto') alertas.push('hooper_alto');
  if (
    params.asistencia30d !== null &&
    params.asistencia30d !== undefined &&
    params.asistencia30d < thresholds.alertas.asistenciaBaja
  ) {
    alertas.push('asistencia_baja');
  }
  if ((params.formulariosPendientes ?? 0) >= thresholds.alertas.formulariosPendientes) {
    alertas.push('formularios_pendientes');
  }
  if ((params.molestiasRepetidas ?? 0) > 0) alertas.push('molestias_repetidas');
  return alertas;
}
