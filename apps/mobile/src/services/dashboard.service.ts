import { where } from 'firebase/firestore';

import { thresholds } from '../domain/config/thresholds';
import type { KpisInput } from '../domain/coordinador/kpis';
import { sumarDias } from '../domain/intervalos';
import type {
  Asistencia,
  Division,
  Entrenamiento,
  Equipo,
  Partido,
  Persona,
  Salud,
  Solicitud,
} from '../models';
import { listEntities } from './firestore-base.service';
import { paths } from './paths';

/**
 * Datos del dashboard del coordinador (§8.2) y de la vista de disponibilidad de recursos.
 * Solo lecturas; los cálculos son puros (`domain/coordinador/kpis`, `recursos`).
 */

const porTemporada = (t: string) => where('temporada_uid', '==', t);

/** Entrenamientos y partidos de la temporada con inicio en `[desde, hasta)`. */
export async function eventosEntre(
  clubId: string,
  temporadaUid: string,
  desde: Date,
  hasta: Date,
): Promise<{ entrenamientos: Entrenamiento[]; partidos: Partido[] }> {
  const rango = [
    porTemporada(temporadaUid),
    where('fecha_inicio', '>=', desde),
    where('fecha_inicio', '<', hasta),
  ];
  const [entrenamientos, partidos] = await Promise.all([
    listEntities<Entrenamiento>(paths.entrenamientos(clubId), rango),
    listEntities<Partido>(paths.partidos(clubId), rango),
  ]);
  return { entrenamientos, partidos };
}

/** Asistencia registrada de los eventos de los últimos 30 días (§9.1). */
async function asistenciasRecientes(
  clubId: string,
  temporadaUid: string,
  hoy: Date,
): Promise<Pick<Asistencia, 'estado'>[]> {
  const desde = sumarDias(hoy, -thresholds.asistencia.ventanaDias);
  const { entrenamientos, partidos } = await eventosEntre(clubId, temporadaUid, desde, hoy);
  const conLista = [
    ...entrenamientos
      .filter((e) => e.asistencia_registrada_en)
      .map((e) => paths.asistencia(clubId, 'entrenamientos', e.uid)),
    ...partidos
      .filter((p) => p.asistencia_validada)
      .map((p) => paths.asistencia(clubId, 'partidos', p.uid)),
  ];
  const listas = await Promise.all(
    conLista.map((ruta) => listEntities<Asistencia>(ruta, [], { includeDeleted: true })),
  );
  return listas.flat();
}

export async function cargarDatosDashboard(
  clubId: string,
  temporadaUid: string | null,
  hoy: Date,
): Promise<KpisInput> {
  const [equipos, divisiones, personas, salud, solicitudes, asistencias] = await Promise.all([
    temporadaUid
      ? listEntities<Equipo>(paths.equipos(clubId), [porTemporada(temporadaUid)])
      : Promise.resolve([]),
    temporadaUid
      ? listEntities<Division>(paths.divisiones(clubId), [porTemporada(temporadaUid)])
      : Promise.resolve([]),
    listEntities<Persona>(paths.personas(clubId)),
    listEntities<Salud>(paths.salud(clubId), [where('tipo', '==', 'lesion')]),
    listEntities<Solicitud>(paths.solicitudes(clubId), [where('estado', '==', 'pendiente')]),
    temporadaUid ? asistenciasRecientes(clubId, temporadaUid, hoy) : Promise.resolve([]),
  ]);
  return { equipos, divisiones, personas, salud, solicitudes, asistencias };
}
