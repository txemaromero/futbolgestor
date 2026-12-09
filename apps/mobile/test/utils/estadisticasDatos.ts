/**
 * Datos de prueba de las estadísticas (Fase 8), coherentes con `coordinadorDatos.ts` (equipo
 * `eq-1` de Infantil con Ana, Luis y Marta; `eq-2` de Alevín con «Otro») y con `HOY` de
 * `eventosDatos.ts` (martes 10-mar-2026, 09:00). `statsServiceMock` sustituye a
 * `services/stats.service` leyendo de `statsDatos`; `resetStats` lo restaura.
 *
 * Asistencia de la temporada (P presente · A ausente · J justificado):
 *
 *   evento     ana  luis  marta
 *   e-1201      A    P     —      (1-dic: fuera del último trimestre)
 *   e-0210      P    P     A
 *   par-0214    P    P     P      acta cerrada 2-1
 *   e-0217      P    A     P
 *   e-0224      J    P     P
 *   e-0303      P    P     A
 *   e-0305      P    P     P
 *   par-0307    P    A     P      acta cerrada 1-1 (Luis: doble amarilla)
 *   e-0312      (programado)
 */
import { vi } from 'vitest';

import type {
  Bienestar,
  Entrenamiento,
  EstadisticasJugador,
  EstadoAsistencia,
  Partido,
  Salud,
} from '../../src/models';

const audit = {
  creado_en: new Date(2025, 11, 1),
  creado_por: 'u-coach',
  actualizado_en: new Date(2026, 2, 7),
  actualizado_por: 'u-coach',
  eliminado_en: null,
  eliminado_por: null,
};

type Resumen = Record<string, EstadoAsistencia>;
const r = (ana?: string, luis?: string, marta?: string): Resumen => {
  const estado = (x?: string): EstadoAsistencia | undefined =>
    x === 'P' ? 'presente' : x === 'A' ? 'ausente' : x === 'J' ? 'justificado' : undefined;
  const out: Resumen = {};
  for (const [uid, x] of [
    ['p-ana', ana],
    ['p-luis', luis],
    ['p-marta', marta],
  ] as const) {
    const e = estado(x);
    if (e) out[uid] = e;
  }
  return out;
};

function entreno(uid: string, inicio: Date, resumen?: Resumen, equipo = 'eq-1'): Entrenamiento {
  return {
    ...audit,
    uid,
    equipo_uid: equipo,
    temporada_uid: '2025-26',
    fecha_inicio: inicio,
    fecha_fin: new Date(inicio.getTime() + 90 * 60_000),
    lugar: 'Ciudad deportiva',
    recurso_uids: [],
    titulo: resumen ? `Sesión ${uid}` : undefined,
    estado: resumen ? 'finalizado' : 'programado',
    ...(resumen ? { asistencia_resumen: resumen } : {}),
  };
}

function partido(
  uid: string,
  inicio: Date,
  rival: string,
  marcador: Partido['marcador'] | null,
  resumen?: Resumen,
  equipo = 'eq-1',
): Partido {
  return {
    ...audit,
    uid,
    equipo_uid: equipo,
    temporada_uid: '2025-26',
    rival,
    condicion: 'local',
    fecha_inicio: inicio,
    lugar: 'Ciudad deportiva',
    recurso_uids: [],
    competicion: 'liga',
    configuracion: { partes: 2, minutos_por_parte: 45 },
    estado: marcador ? 'finalizado' : 'programado',
    parte_actual: marcador ? 2 : 0,
    reloj: { segundos_pausados: 0 },
    marcador: marcador ?? { propio: 0, rival: 0 },
    alineacion: [],
    asistencia_validada: Boolean(resumen),
    ...(resumen ? { asistencia_resumen: resumen } : {}),
    acta_cerrada: Boolean(marcador),
  };
}

const d = (mes: number, dia: number, hora = 18) => new Date(2026, mes - 1, dia, hora);

export function stat(
  jugador: string,
  extra: Partial<EstadisticasJugador> = {},
): EstadisticasJugador {
  return {
    ...audit,
    uid: jugador,
    equipo_uid: 'eq-1',
    jugador_uid: jugador,
    convocado: true,
    titular: true,
    minutos: 90,
    goles: 0,
    goles_propia: 0,
    asistencias: 0,
    amarillas: 0,
    rojas: 0,
    ...extra,
  };
}

function bien(
  jugador: string,
  evento: string,
  fecha: Date,
  datos: Record<string, number>,
  fase: 'pre' | 'post',
): Bienestar {
  return {
    ...audit,
    uid: `${evento}_${jugador}_${fase}`,
    jugador_uid: jugador,
    equipo_uid: 'eq-1',
    evento_tipo: evento.startsWith('par') ? 'partido' : 'entrenamiento',
    evento_uid: evento,
    fase,
    fecha,
    ...datos,
  } as Bienestar;
}

const preAna = (evento: string, fecha: Date, dolor = 2) =>
  bien(
    'p-ana',
    evento,
    fecha,
    { calidad_sueno: 8, estres: 2, fatiga: 3, dolor_muscular: dolor },
    'pre',
  );
const postAna = (evento: string, fecha: Date) =>
  bien('p-ana', evento, fecha, { rpe: 6, duracion_min: 90 }, 'post');

function base() {
  const entrenamientos = [
    entreno('e-1201', new Date(2025, 11, 1, 18), r('A', 'P')),
    entreno('e-0210', d(2, 10), r('P', 'P', 'A')),
    entreno('e-0217', d(2, 17), r('P', 'A', 'P')),
    entreno('e-0224', d(2, 24), r('J', 'P', 'P')),
    entreno('e-0303', d(3, 3), r('P', 'P', 'A')),
    entreno('e-0305', d(3, 5), r('P', 'P', 'P')),
    entreno('e-0312', d(3, 12)),
    entreno('e-otro', d(3, 4), { 'p-otro': 'presente' }, 'eq-2'),
  ];
  const partidos = [
    partido('par-0214', d(2, 14, 10), 'CD Lago', { propio: 2, rival: 1 }, r('P', 'P', 'P')),
    partido('par-0307', d(3, 7, 10), 'SD Puerto', { propio: 1, rival: 1 }, r('P', 'A', 'P')),
    partido('par-0314', d(3, 14, 10), 'CF Alameda', null),
  ];
  const statsPartidos = new Map<string, EstadisticasJugador[]>([
    [
      'par-0214',
      [
        stat('p-ana', { goles: 1, amarillas: 1 }),
        stat('p-luis', { minutos: 60 }),
        stat('p-marta', { titular: false, minutos: 30 }),
      ],
    ],
    [
      'par-0307',
      [
        stat('p-ana', { minutos: 70 }),
        stat('p-marta'),
        // Luis vio la doble amarilla (dos amarillas y una roja).
        stat('p-luis', { minutos: 55, amarillas: 2, rojas: 1 }),
      ],
    ],
  ]);

  const bienestar: Bienestar[] = [
    ...(
      [
        ['e-0210', d(2, 10)],
        ['e-0217', d(2, 17)],
        ['e-0224', d(2, 24)],
        ['e-0303', d(3, 3)],
        ['e-0305', d(3, 5)],
      ] as const
    ).map(([e, f]) => postAna(e, f)),
    preAna('e-0303', d(3, 3), 4),
    preAna('e-0305', d(3, 5)),
    bien(
      'p-luis',
      'e-0305',
      d(3, 5),
      { calidad_sueno: 4, estres: 6, fatiga: 6, dolor_muscular: 6 },
      'pre',
    ),
  ];
  const salud: Salud[] = [
    {
      ...audit,
      uid: 'les-marta',
      jugador_uid: 'p-marta',
      equipo_uid: 'eq-1',
      tipo: 'lesion',
      gravedad: 'moderada',
      fecha_inicio: d(3, 3),
      estado: 'activa',
      reportado_por: 'p-coach',
      revisada: true,
    },
  ];
  return {
    entrenamientos,
    partidos,
    statsPartidos,
    bienestar,
    salud,
    enviados: new Map([
      ['eq-1', 10],
      ['eq-2', 1],
    ]),
  };
}

export const statsDatos = base();

export function resetStats(): void {
  Object.assign(statsDatos, base());
}

/**
 * Temporada anterior (2024/25, del 1-jul-2024 al 30-jun-2025; BL-19), para `eq-old` (Luis) y
 * `eq-old2` (Marta), que el test añade a los equipos:
 *
 *   evento     luis   marta
 *   e-o1        P      —      6-may-2025
 *   e-o2        P      —      13-may-2025
 *   par-o1      P      —      17-may-2025, acta cerrada 3-0 (2 goles de Luis)
 *   e-o3        A      —      3-jun-2025
 *   e-o4        —      P      10-jun-2025 (eq-old2)
 *   e-o5        P      —      5-jul-2025: ya fuera de la temporada
 *
 * Bienestar de Luis: un pre dentro de la temporada (sueño 7) y otro después (sueño 2). Salud de
 * `eq-old`: una lesión de Luis abierta al terminar la temporada (alta el 10-jul-2025) y otra
 * dada de alta antes (20-jun-2025).
 */
export function conTemporadaAnterior(): void {
  const o = (mes: number, dia: number, hora = 18) => new Date(2025, mes - 1, dia, hora);
  const luis = r(undefined, 'P');
  statsDatos.entrenamientos.push(
    entreno('e-o1', o(5, 6), luis, 'eq-old'),
    entreno('e-o2', o(5, 13), luis, 'eq-old'),
    entreno('e-o3', o(6, 3), r(undefined, 'A'), 'eq-old'),
    entreno('e-o4', o(6, 10), r(undefined, undefined, 'P'), 'eq-old2'),
    entreno('e-o5', o(7, 5), luis, 'eq-old'),
  );
  statsDatos.partidos.push(
    partido('par-o1', o(5, 17, 10), 'CD Antiguo', { propio: 3, rival: 0 }, luis, 'eq-old'),
  );
  statsDatos.statsPartidos.set('par-o1', [stat('p-luis', { equipo_uid: 'eq-old', goles: 2 })]);
  const pre = (evento: string, fecha: Date, sueno: number): Bienestar => ({
    ...bien(
      'p-luis',
      evento,
      fecha,
      { calidad_sueno: sueno, estres: 3, fatiga: 3, dolor_muscular: 2 },
      'pre',
    ),
    equipo_uid: 'eq-old',
  });
  statsDatos.bienestar.push(pre('e-o3', o(6, 3), 7), pre('e-o5', o(7, 5), 2));
  const lesion = (uid: string, alta: Date): Salud => ({
    ...audit,
    uid,
    jugador_uid: 'p-luis',
    equipo_uid: 'eq-old',
    tipo: 'lesion',
    gravedad: 'leve',
    fecha_inicio: o(6, 1),
    fecha_alta: alta,
    estado: 'alta',
    reportado_por: 'p-coach',
    revisada: true,
  });
  statsDatos.salud.push(lesion('les-o1', o(7, 10, 9)), lesion('les-o2', o(6, 20, 9)));
}

const enRango = <T extends { equipo_uid: string; fecha_inicio: Date }>(
  lista: readonly T[],
  alcance: readonly string[] | 'all',
  desde: Date,
  hasta: Date,
) =>
  lista.filter(
    (e) =>
      (alcance === 'all' || alcance.includes(e.equipo_uid)) &&
      e.fecha_inicio.getTime() >= desde.getTime() &&
      e.fecha_inicio.getTime() < hasta.getTime(),
  );

export const statsServiceMock = {
  cargarEventosEstadisticas: vi.fn(
    async (_c: string, alcance: readonly string[] | 'all', desde: Date, hasta: Date) => ({
      entrenamientos: enRango(statsDatos.entrenamientos, alcance, desde, hasta),
      partidos: enRango(statsDatos.partidos, alcance, desde, hasta),
    }),
  ),
  cargarEstadisticasJugador: vi.fn(
    async (_c: string, partidos: readonly string[], jugador: string) =>
      new Map(
        partidos.flatMap((p) => {
          const s = statsDatos.statsPartidos.get(p)?.find((x) => x.jugador_uid === jugador);
          return s ? [[p, s] as const] : [];
        }),
      ),
  ),
  cargarEstadisticasPartidos: vi.fn(
    async (_c: string, partidos: readonly string[]) =>
      new Map(partidos.map((p) => [p, statsDatos.statsPartidos.get(p) ?? []])),
  ),
  cargarBienestarJugador: vi.fn(async (_c: string, equipo: string, jugador: string, desde: Date) =>
    statsDatos.bienestar.filter(
      (b) =>
        b.equipo_uid === equipo &&
        b.jugador_uid === jugador &&
        b.fecha.getTime() >= desde.getTime(),
    ),
  ),
  cargarSaludJugador: vi.fn(async (_c: string, equipo: string, jugador: string) =>
    statsDatos.salud.filter((s) => s.equipo_uid === equipo && s.jugador_uid === jugador),
  ),
  cargarSaludEquipos: vi.fn(async (_c: string, alcance: readonly string[] | 'all') =>
    statsDatos.salud.filter((s) => alcance === 'all' || alcance.includes(s.equipo_uid)),
  ),
  cargarBienestarEquipos: vi.fn(async (_c: string, equipos: readonly string[], desde: Date) =>
    statsDatos.bienestar.filter(
      (b) => equipos.includes(b.equipo_uid) && b.fecha.getTime() >= desde.getTime(),
    ),
  ),
  contarBienestarEquipos: vi.fn(
    async (_c: string, equipos: readonly string[]) =>
      new Map(equipos.map((e) => [e, statsDatos.enviados.get(e) ?? 0])),
  ),
};

export const shareServiceMock = {
  compartirTexto: vi.fn(async () => true),
  compartirImagen: vi.fn(async () => undefined),
  compartirPdf: vi.fn(async () => undefined),
};
