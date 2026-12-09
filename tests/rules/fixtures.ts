import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';

import { auditCreate, seed, seededAudit, ts, tsIn, type DocData } from './helpers';

/**
 * Escenario común de los tests de reglas.
 *
 * club-a · temporada t-2526 · equipos eq-1 y eq-2
 *   u-coord  (p-coord)  coordinador
 *   u-coach  (p-coach)  entrenador de eq-1      u-coach2 (p-coach2) entrenador de eq-2
 *   u-asist  (p-asist)  ayudante de eq-1
 *   u-jug    (p-jug)    jugador de eq-1         u-jug2   (p-jug2)   jugador de eq-2
 *   u-fam    (p-fam)    familiar de p-jug       u-fam2   (p-fam2)   familiar de p-jug2
 *   u-bloq   (p-bloq)   jugador bloqueado       u-pend              solicitud pendiente
 *   u-out               autenticado sin club
 * club-b · u-coordB coordinador
 */
export const C = 'club-a';
export const CB = 'club-b';
export const T = 't-2526';
export const EQ1 = 'eq-1';
export const EQ2 = 'eq-2';

export const U = {
  coord: 'u-coord',
  coach: 'u-coach',
  coach2: 'u-coach2',
  asist: 'u-asist',
  jug: 'u-jug',
  jug2: 'u-jug2',
  fam: 'u-fam',
  fam2: 'u-fam2',
  bloq: 'u-bloq',
  pend: 'u-pend',
  out: 'u-out',
  coordB: 'u-coordB',
} as const;

export const P = {
  coord: 'p-coord',
  coach: 'p-coach',
  coach2: 'p-coach2',
  asist: 'p-asist',
  jug: 'p-jug',
  jug2: 'p-jug2',
  fam: 'p-fam',
  fam2: 'p-fam2',
  bloq: 'p-bloq',
} as const;

export const club = (c: string = C) => `clubs/${c}`;
export const path = (rel: string, c: string = C) => `clubs/${c}/${rel}`;

interface MiembroOpts {
  roles: string[];
  estado?: string;
  entrenador?: string[];
  ayudante?: string[];
  jugador?: string[];
  tutelados?: string[];
  familiar?: string[];
}

export function miembroData(persona: string, o: MiembroOpts): DocData {
  return {
    persona_uid: persona,
    roles: o.roles,
    estado: o.estado ?? 'activo',
    equipos_entrenador: o.entrenador ?? [],
    equipos_ayudante: o.ayudante ?? [],
    equipos_jugador: o.jugador ?? [],
    jugadores_tutelados: o.tutelados ?? [],
    equipos_familiar: o.familiar ?? [],
    ...seededAudit(),
  };
}

interface PersonaOpts {
  roles: string[];
  user?: string | null;
  equipo?: string | null;
  familiares?: string[];
  tutelados?: string[];
}

export function personaData(nombre: string, o: PersonaOpts): DocData {
  return {
    user_uid: o.user ?? null,
    nombre,
    apellidos: 'Test',
    roles: o.roles,
    estado: 'activo',
    bloqueado: false,
    familiares_uids: o.familiares ?? [],
    tutelados_uids: o.tutelados ?? [],
    equipo_uid: o.equipo ?? null,
  };
}

export const clubData = (nombre = 'Club A', codigo = 'ABCD1234'): DocData => ({
  nombre,
  nombre_corto: nombre.slice(0, 10),
  codigo_invitacion: codigo,
  configuracion: {
    max_jugadores_equipo: 25,
    amarillas_para_sancion: 5,
    partidos_sancion_roja: 1,
    horas_cierre_convocatoria: 0,
  },
});

export const equipoData = (nombre: string, jugadores: string[] = []): DocData => ({
  temporada_uid: T,
  categoria_uid: 'cat-ale',
  nombre,
  entrenadores_uids: [],
  ayudantes_uids: [],
  jugadores_uids: jugadores,
  es_activo: true,
});

export const entrenamientoData = (equipo: string): DocData => ({
  equipo_uid: equipo,
  temporada_uid: T,
  fecha_inicio: ts('2026-12-01T18:00:00Z'),
  fecha_fin: ts('2026-12-01T19:30:00Z'),
  lugar: 'Campo 1',
  recurso_uids: [],
  estado: 'programado',
});

export const partidoData = (equipo: string, extra: DocData = {}): DocData => ({
  equipo_uid: equipo,
  temporada_uid: T,
  rival: 'CD Rival',
  condicion: 'local',
  fecha_inicio: ts('2026-12-06T10:00:00Z'),
  lugar: 'Campo 1',
  recurso_uids: [],
  competicion: 'liga',
  configuracion: { partes: 2, minutos_por_parte: 25 },
  estado: 'programado',
  parte_actual: 0,
  reloj: { segundos_pausados: 0 },
  marcador: { propio: 0, rival: 0 },
  alineacion: [],
  asistencia_validada: false,
  acta_cerrada: false,
  ...extra,
});

export const convocatoriaData = (
  equipo: string,
  jugadores: string[],
  estado = 'publicada',
  extra: DocData = {},
): DocData => ({
  evento_tipo: 'partido',
  evento_uid: 'par-1',
  equipo_uid: equipo,
  temporada_uid: T,
  titulo: 'Jornada 10',
  fecha_evento: ts('2026-12-06T10:00:00Z'),
  lugar: 'Campo 1',
  estado,
  jugadores_uids: jugadores,
  jugadores_externos_uids: [],
  cierre_respuestas_en: tsIn(48),
  notificacion_fallida_uids: [],
  ...extra,
});

export const asistenciaData = (equipo: string, registradoPor: string, uid: string): DocData => ({
  equipo_uid: equipo,
  estado: 'presente',
  registrado_por: registradoPor,
  registrado_en: auditCreate(uid).creado_en,
  ...auditCreate(uid),
});

export const bienestarPreData = (jugador: string, equipo: string, evento = 'ent-1'): DocData => ({
  jugador_uid: jugador,
  equipo_uid: equipo,
  evento_tipo: 'entrenamiento',
  evento_uid: evento,
  fase: 'pre',
  fecha: ts('2026-12-01T17:00:00Z'),
  calidad_sueno: 7,
  estres: 3,
  fatiga: 4,
  dolor_muscular: 2,
});

export const saludData = (jugador: string, equipo: string, extra: DocData = {}): DocData => ({
  jugador_uid: jugador,
  equipo_uid: equipo,
  tipo: 'molestia',
  zona: 'rodilla',
  gravedad: 'leve',
  fecha_inicio: ts('2026-11-20T10:00:00Z'),
  estado: 'activa',
  reportado_por: P.coach,
  revisada: true,
  ...extra,
});

export const documentoData = (jugador: string, docId: string, subidoPor: string): DocData => ({
  jugador_uid: jugador,
  equipo_uid: EQ1,
  tipo: 'reconocimiento',
  nombre: 'Reconocimiento médico 2026',
  storage_path: `clubs/${C}/medico/${jugador}/${docId}`,
  content_type: 'application/pdf',
  tamano_bytes: 120_000,
  fecha_documento: ts('2026-09-01T10:00:00Z'),
  subido_por: subidoPor,
});

/** Siembra el escenario completo (sin reglas). */
export async function seedScenario(env: RulesTestEnvironment): Promise<void> {
  const a = seededAudit();
  await seed(env, {
    // Clubes y códigos
    [club()]: { ...clubData(), ...a },
    'codigos_invitacion/ABCD1234': {
      club_uid: C,
      club_nombre: 'Club A',
      creado_en: ts('2026-01-01T10:00:00Z'),
      creado_por: U.coord,
    },
    [club(CB)]: { ...clubData('Club B', 'BBBB2222'), ...a },
    // Miembros
    [path(`miembros/${U.coord}`)]: miembroData(P.coord, { roles: ['coordinador'] }),
    [path(`miembros/${U.coach}`)]: miembroData(P.coach, {
      roles: ['entrenador'],
      entrenador: [EQ1],
    }),
    [path(`miembros/${U.coach2}`)]: miembroData(P.coach2, {
      roles: ['entrenador'],
      entrenador: [EQ2],
    }),
    [path(`miembros/${U.asist}`)]: miembroData(P.asist, { roles: ['ayudante'], ayudante: [EQ1] }),
    [path(`miembros/${U.jug}`)]: miembroData(P.jug, { roles: ['jugador'], jugador: [EQ1] }),
    [path(`miembros/${U.jug2}`)]: miembroData(P.jug2, { roles: ['jugador'], jugador: [EQ2] }),
    [path(`miembros/${U.fam}`)]: miembroData(P.fam, {
      roles: ['familiar'],
      tutelados: [P.jug],
      familiar: [EQ1],
    }),
    [path(`miembros/${U.fam2}`)]: miembroData(P.fam2, {
      roles: ['familiar'],
      tutelados: [P.jug2],
      familiar: [EQ2],
    }),
    [path(`miembros/${U.bloq}`)]: miembroData(P.bloq, {
      roles: ['jugador'],
      estado: 'bloqueado',
      jugador: [EQ1],
    }),
    [path(`miembros/${U.coordB}`, CB)]: miembroData('p-coordB', { roles: ['coordinador'] }),
    [path(`solicitudes/${U.pend}`)]: {
      email: `${U.pend}@test.local`,
      nombre: 'Pendiente',
      estado: 'pendiente',
      ...a,
    },
    // Personas
    [path(`personas/${P.coord}`)]: {
      ...personaData('Coord', { roles: ['coordinador'], user: U.coord }),
      ...a,
    },
    [path(`personas/${P.coach}`)]: {
      ...personaData('Coach', { roles: ['entrenador'], user: U.coach }),
      ...a,
    },
    [path(`personas/${P.coach2}`)]: {
      ...personaData('Coach2', { roles: ['entrenador'], user: U.coach2 }),
      ...a,
    },
    [path(`personas/${P.asist}`)]: {
      ...personaData('Asist', { roles: ['ayudante'], user: U.asist }),
      ...a,
    },
    [path(`personas/${P.jug}`)]: {
      ...personaData('Jug', { roles: ['jugador'], user: U.jug, equipo: EQ1, familiares: [P.fam] }),
      ...a,
    },
    [path(`personas/${P.jug2}`)]: {
      ...personaData('Jug2', {
        roles: ['jugador'],
        user: U.jug2,
        equipo: EQ2,
        familiares: [P.fam2],
      }),
      ...a,
    },
    [path(`personas/${P.fam}`)]: {
      ...personaData('Fam', { roles: ['familiar'], user: U.fam, tutelados: [P.jug] }),
      ...a,
    },
    [path(`personas/${P.fam2}`)]: {
      ...personaData('Fam2', { roles: ['familiar'], user: U.fam2, tutelados: [P.jug2] }),
      ...a,
    },
    [path(`personas/${P.bloq}`)]: {
      ...personaData('Bloq', { roles: ['jugador'], user: U.bloq, equipo: EQ1 }),
      ...a,
    },
    [path(`personas/${P.jug}/privado/datos`)]: {
      fecha_nacimiento: ts('2014-03-01T00:00:00Z'),
      alergias_y_observaciones: 'Ninguna',
      ...a,
    },
    [path(`personas/${P.jug2}/privado/datos`)]: {
      fecha_nacimiento: ts('2014-05-01T00:00:00Z'),
      ...a,
    },
    // Estructura
    [path(`temporadas/${T}`)]: {
      nombre: '2025/26',
      slug: '2025-26',
      fecha_inicio: ts('2025-08-01T00:00:00Z'),
      fecha_fin: ts('2026-06-30T00:00:00Z'),
      estado: 'abierta',
      es_activa: true,
      ...a,
    },
    [path('categorias/cat-ale')]: {
      nombre: 'Alevín',
      edad_min: 10,
      edad_max: 11,
      genero: 'mixto',
      modalidad: 'F7',
      orden: 1,
      ...a,
    },
    [path(`equipos/${EQ1}`)]: {
      ...equipoData('Alevín A', [P.jug, P.bloq]),
      entrenadores_uids: [P.coach],
      ayudantes_uids: [P.asist],
      ...a,
    },
    [path(`equipos/${EQ2}`)]: {
      ...equipoData('Alevín B', [P.jug2]),
      entrenadores_uids: [P.coach2],
      ...a,
    },
    [path('equipos/eq-b1', CB)]: { ...equipoData('Equipo B1'), ...a },
    // Eventos
    [path('entrenamientos/ent-1')]: { ...entrenamientoData(EQ1), ...a },
    [path('entrenamientos/ent-2')]: { ...entrenamientoData(EQ2), ...a },
    [path(`entrenamientos/ent-1/asistencia/${P.jug}`)]: {
      equipo_uid: EQ1,
      estado: 'presente',
      registrado_por: P.coach,
      registrado_en: ts('2026-01-01T10:00:00Z'),
      ...a,
    },
    [path('partidos/par-1')]: { ...partidoData(EQ1), ...a },
    [path('partidos/par-2')]: { ...partidoData(EQ2), ...a },
    [path('partidos/par-vivo')]: {
      ...partidoData(EQ1, { estado: 'en_curso', parte_actual: 1, asistencia_validada: true }),
      ...a,
    },
    [path('partidos/par-cerrado')]: {
      ...partidoData(EQ1, {
        estado: 'finalizado',
        parte_actual: 2,
        asistencia_validada: true,
        acta_cerrada: true,
        acta_cerrada_en: ts('2026-01-01T12:00:00Z'),
        acta_cerrada_por: P.coach,
      }),
      ...a,
    },
    [path('partidos/par-cerrado/incidencias/inc-1')]: {
      equipo_uid: EQ1,
      tipo: 'gol',
      equipo: 'propio',
      parte: 1,
      minuto: 10,
      minuto_anadido: 0,
      jugador_uid: P.jug,
      anulada: false,
      registrado_por: P.coach,
      registrado_en: ts('2026-01-01T11:00:00Z'),
      ...a,
    },
    [path('partidos/par-vivo/incidencias/inc-v')]: {
      equipo_uid: EQ1,
      tipo: 'amarilla',
      equipo: 'propio',
      parte: 1,
      minuto: 5,
      minuto_anadido: 0,
      jugador_uid: P.jug,
      anulada: false,
      registrado_por: P.coach,
      registrado_en: ts('2026-01-01T11:00:00Z'),
      ...a,
    },
    [path(`partidos/par-cerrado/estadisticas_jugador/${P.jug}`)]: {
      equipo_uid: EQ1,
      jugador_uid: P.jug,
      convocado: true,
      titular: true,
      minutos: 50,
      goles: 1,
      goles_propia: 0,
      asistencias: 0,
      amarillas: 0,
      rojas: 0,
      ...a,
    },
    // Convocatorias
    [path('convocatorias/conv-1')]: { ...convocatoriaData(EQ1, [P.jug]), ...a },
    [path('convocatorias/conv-borrador')]: { ...convocatoriaData(EQ1, [P.jug], 'borrador'), ...a },
    [path('convocatorias/conv-cerrada')]: {
      ...convocatoriaData(EQ1, [P.jug], 'publicada', { cierre_respuestas_en: tsIn(-1) }),
      ...a,
    },
    [path('convocatorias/conv-2')]: { ...convocatoriaData(EQ2, [P.jug2]), ...a },
    [path(`convocatorias/conv-1/respuestas/${P.jug}`)]: {
      equipo_uid: EQ1,
      jugador_uid: P.jug,
      estado: 'pendiente',
      respondido_por: null,
      respondido_en: null,
      ...a,
    },
    // Bienestar y salud
    [path(`bienestar/ent-1_${P.jug}_pre`)]: {
      ...bienestarPreData(P.jug, EQ1),
      ...seededAudit(new Date(Date.now() - 3_600_000)),
    },
    [path(`bienestar/ent-0_${P.jug}_pre`)]: {
      ...bienestarPreData(P.jug, EQ1, 'ent-0'),
      ...seededAudit(new Date(Date.now() - 48 * 3_600_000)),
    },
    [path(`bienestar/ent-1_${P.jug}_pre/privado/ciclo`)]: {
      jugador_uid: P.jug,
      equipo_uid: EQ1,
      evento_uid: 'ent-1',
      fase_menstrual: 'folicular',
      ...a,
    },
    [path('salud/sal-1')]: { ...saludData(P.jug, EQ1), ...a },
    [path('salud/sal-1/seguimiento/seg-1')]: {
      fecha: ts('2026-11-21T10:00:00Z'),
      nota: 'Mejora',
      progreso_pct: 40,
      registrado_por: P.coach,
      ...a,
    },
    [path('salud/sal-2')]: { ...saludData(P.jug2, EQ2), ...a },
    [path('sanciones/san-1')]: {
      jugador_uid: P.jug,
      equipo_uid: EQ1,
      motivo: 'roja',
      partidos_restantes: 1,
      ...a,
    },
    [path('documentos_medicos/doc-1')]: { ...documentoData(P.jug, 'doc-1', P.coord), ...a },
    [path('auditoria/aud-1')]: {
      actor_uid: U.coord,
      accion: 'otro',
      entidad: 'club',
      entidad_uid: C,
      timestamp: ts('2026-01-01T10:00:00Z'),
    },
  });
}
