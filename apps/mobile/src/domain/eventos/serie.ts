import type { Entrenamiento, Temporada } from '../../models';
import { inicioDelDia, sumarDias, type Intervalo } from '../intervalos';
import { esGestionable } from './evento';
import { conHora, dentroDeTemporada, fechaAuditoria, type EntrenamientoInput } from './validacion';

/**
 * Series de entrenamientos (repetición semanal, BL-11, ADR-0080): editar o cancelar un
 * entrenamiento y los siguientes de su serie que siguen programados. De una edición solo se
 * llevan a los demás los campos que cambian; lo que cada uno tenga distinto se respeta.
 */

/** A qué entrenamientos de la serie se aplica una edición o una cancelación. */
export type AlcanceSerie = 'este' | 'siguientes';

type EventoSerie = Pick<Entrenamiento, 'uid' | 'fecha_inicio' | 'estado' | 'serie_uid'> & {
  eliminado_en?: Date | null;
};

/**
 * El entrenamiento y los siguientes de su serie que siguen programados, por hora de inicio.
 * El propio va siempre el primero; sin serie, solo él.
 */
export function siguientesDeSerie<T extends EventoSerie>(serie: readonly T[], desde: T): T[] {
  if (!desde.serie_uid) return [desde];
  const inicio = desde.fecha_inicio.getTime();
  const resto = serie
    .filter(
      (e) =>
        e.uid !== desde.uid &&
        e.serie_uid === desde.serie_uid &&
        !e.eliminado_en &&
        esGestionable(e) &&
        e.fecha_inicio.getTime() >= inicio,
    )
    .sort(
      (a, b) => a.fecha_inicio.getTime() - b.fecha_inicio.getTime() || a.uid.localeCompare(b.uid),
    );
  return [desde, ...resto];
}

const TEXTOS = ['titulo', 'descripcion', 'objetivos'] as const;

/** Lo que cambia una edición, para llevarlo a los siguientes de la serie. */
export interface CambiosSerie {
  /** Días que se mueve cada entrenamiento (0: el día no cambia). */
  dias: number;
  /** Horario nuevo (hora local de inicio y fin) si cambió alguna de las dos. */
  horario: { inicio: Date; fin: Date } | null;
  lugar?: string;
  recurso_uids?: string[];
  /** `null`: se vacía. */
  titulo?: string | null;
  descripcion?: string | null;
  objetivos?: string | null;
}

const DIA_MS = 86_400_000;
const mismaHora = (a: Date, b: Date) =>
  a.getHours() === b.getHours() && a.getMinutes() === b.getMinutes();
const opcional = (texto: string) => texto.trim() || null;
const ordenados = (uids: readonly string[]) => [...uids].sort().join('\n');

/** Diferencia entre el formulario como se abrió (`antes`) y como se guarda (`despues`). */
export function cambiosDeEdicion(
  antes: EntrenamientoInput,
  despues: EntrenamientoInput,
): CambiosSerie {
  const dias = Math.round(
    (inicioDelDia(despues.dia).getTime() - inicioDelDia(antes.dia).getTime()) / DIA_MS,
  );
  const horario =
    mismaHora(antes.hora_inicio, despues.hora_inicio) && mismaHora(antes.hora_fin, despues.hora_fin)
      ? null
      : { inicio: despues.hora_inicio, fin: despues.hora_fin };
  const cambios: CambiosSerie = { dias, horario };
  if (antes.lugar.trim() !== despues.lugar.trim()) cambios.lugar = despues.lugar.trim();
  if (ordenados(antes.recurso_uids) !== ordenados(despues.recurso_uids)) {
    cambios.recurso_uids = [...despues.recurso_uids];
  }
  for (const k of TEXTOS) {
    if (opcional(antes[k]) !== opcional(despues[k])) cambios[k] = opcional(despues[k]);
  }
  return cambios;
}

export function hayCambios(c: CambiosSerie): boolean {
  return (
    c.dias !== 0 ||
    c.horario !== null ||
    c.lugar !== undefined ||
    c.recurso_uids !== undefined ||
    TEXTOS.some((k) => c[k] !== undefined)
  );
}

type Editable = Pick<
  Entrenamiento,
  'fecha_inicio' | 'fecha_fin' | 'lugar' | 'recurso_uids' | 'titulo' | 'descripcion' | 'objetivos'
>;

export interface EdicionOcurrencia {
  intervalo: Intervalo;
  datos: Pick<Entrenamiento, 'lugar' | 'recurso_uids' | 'titulo' | 'descripcion' | 'objetivos'>;
}

/**
 * Un entrenamiento de la serie con los cambios: se mueve los mismos días (a la misma hora o al
 * horario nuevo) y toma los campos que cambiaron; el resto queda como estaba.
 */
export function aplicarCambios(e: Editable, c: CambiosSerie): EdicionOcurrencia {
  const dia = sumarDias(inicioDelDia(e.fecha_inicio), c.dias);
  const intervalo = c.horario
    ? { inicio: conHora(dia, c.horario.inicio), fin: conHora(dia, c.horario.fin) }
    : { inicio: sumarDias(e.fecha_inicio, c.dias), fin: sumarDias(e.fecha_fin, c.dias) };
  const texto = (k: (typeof TEXTOS)[number]) =>
    c[k] !== undefined ? (c[k] ?? undefined) : e[k] || undefined;
  return {
    intervalo,
    datos: {
      lugar: c.lugar ?? e.lugar,
      recurso_uids: c.recurso_uids ? [...c.recurso_uids] : [...e.recurso_uids],
      titulo: texto('titulo'),
      descripcion: texto('descripcion'),
      objetivos: texto('objetivos'),
    },
  };
}

/** ¿Alguno de los entrenamientos movidos se sale de la temporada? */
export function algunoFueraDeTemporada(
  intervalos: readonly Intervalo[],
  temporada: Pick<Temporada, 'fecha_inicio' | 'fecha_fin'> | null,
): boolean {
  return intervalos.some((i) => !dentroDeTemporada(i.inicio, temporada));
}

/** «Infantil A · 2026-03-12 18:00 → 2026-06-25 18:00 (16) · Fin de la temporada». */
export function resumenCancelacionSerie(
  etiqueta: string,
  eventos: readonly Pick<Entrenamiento, 'fecha_inicio'>[],
  motivo: string,
): string {
  const fechas = eventos.map((e) => e.fecha_inicio.getTime());
  const desde = new Date(Math.min(...fechas));
  const hasta = new Date(Math.max(...fechas));
  return [
    etiqueta,
    `${fechaAuditoria(desde)} → ${fechaAuditoria(hasta)} (${eventos.length})`,
    motivo.trim(),
  ]
    .filter(Boolean)
    .join(' · ');
}
