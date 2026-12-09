/**
 * Datasets de demo (§16) como datos puros y deterministas: rutas de Firestore → documento y
 * usuarios de Auth. Los scripts los escriben con firebase-admin (`writer.ts`) y los tests de
 * reglas los siembran en el emulador para comprobar que son coherentes con la autorización.
 *
 * Reutiliza el dominio de la app: `computeMembership` (miembros) y las semillas de sistemas.
 */
import { sistemasPredefinidos } from '../../apps/mobile/src/domain/coordinador/sistemas';
import { sugerirTemporada } from '../../apps/mobile/src/domain/coordinador/temporadas';
import { claveAgenda } from '../../apps/mobile/src/domain/eventos/evento';
import { inicioDelDia, intervaloPartido, sumarDias } from '../../apps/mobile/src/domain/intervalos';
import { computeMembership } from '../../apps/mobile/src/domain/membership';
import { estadisticasPartido } from '../../apps/mobile/src/domain/partido/estadisticas';
import type { IncidenciaPartido } from '../../apps/mobile/src/domain/partido/incidencias';
import { idSancion, sancionesDelPartido } from '../../apps/mobile/src/domain/partido/sanciones';
import type { EntradaAlineacion, Posicion, Rol } from '../../apps/mobile/src/models';

export type DocData = Record<string, unknown>;

export interface DemoUser {
  uid: string;
  email: string;
  password: string;
  nombre: string;
  apellidos: string;
}

/** Fichero de Cloud Storage (ruta → contenido de texto ASCII y su tipo). */
export interface DemoFile {
  contentType: string;
  contenido: string;
}

export interface Dataset {
  users: DemoUser[];
  /** Ruta completa → datos (las fechas como `Date`; el escritor las convierte a Timestamp). */
  docs: Record<string, DocData>;
  /** Ficheros de Storage (documentos médicos de la demo). */
  files?: Record<string, DemoFile>;
}

export const DEMO_CLUB_ID = 'demo-club-2025';
export const DEMO_TEAM_ID = 'infantil-preferente';
export const DEMO_PASSWORD = 'A123456789';
export const DEMO_CODE = 'DEMO2025';
export const TEMPORADA_ACTIVA = '2025-26';
export const TEMPORADA_ANTERIOR = '2024-25';

export const INIT_CLUB_ID = 'club-inicial';
export const INIT_EMAIL = 'coordinador.demo@futbolgestor.local';
export const INIT_PASSWORD = 'Futbolgestor123!';
export const INIT_CODE = 'INICIO26';

const PREFERENCIAS = {
  convocatorias: true,
  cambios_evento: true,
  respuestas: true,
  salud: true,
  recordatorios: true,
  partidos: true,
};

function audit(now: Date): DocData {
  return {
    creado_en: now,
    creado_por: 'seed',
    actualizado_en: now,
    actualizado_por: 'seed',
    eliminado_en: null,
    eliminado_por: null,
  };
}

const club = (c: string, rel = '') => (rel ? `clubs/${c}/${rel}` : `clubs/${c}`);

// ---------------------------------------------------------------------------------------
// Nombres deterministas
// ---------------------------------------------------------------------------------------

const NOMBRES = [
  'Lucía',
  'Hugo',
  'Martina',
  'Mateo',
  'Sofía',
  'Leo',
  'Paula',
  'Daniel',
  'Valeria',
  'Pablo',
  'Julia',
  'Álvaro',
  'Daniela',
  'Adrián',
  'Alba',
  'Marco',
  'Carla',
  'Iker',
  'Noa',
  'Enzo',
];
const APELLIDOS = [
  'García',
  'Fernández',
  'González',
  'Rodríguez',
  'López',
  'Martínez',
  'Sánchez',
  'Pérez',
  'Gómez',
  'Martín',
  'Jiménez',
  'Ruiz',
  'Hernández',
  'Díaz',
  'Moreno',
  'Muñoz',
  'Álvarez',
  'Romero',
  'Navarro',
  'Torres',
];

function nombreDe(i: number): { nombre: string; apellidos: string } {
  const nombre = NOMBRES[i % NOMBRES.length] ?? 'Ana';
  const a1 = APELLIDOS[(i * 7) % APELLIDOS.length] ?? 'García';
  const a2 = APELLIDOS[(i * 3 + 5) % APELLIDOS.length] ?? 'López';
  return { nombre, apellidos: `${a1} ${a2}` };
}

/** Posiciones de una plantilla tipo: 2 porteros, 6 defensas, 5 centrocampistas y el resto arriba. */
const POSICIONES_PLANTILLA: Posicion[] = [
  'portero',
  'lateral_derecho',
  'defensa_central',
  'defensa_central',
  'lateral_izquierdo',
  'mediocentro_defensivo',
  'mediocentro',
  'interior_derecho',
  'interior_izquierdo',
  'extremo_derecho',
  'delantero_centro',
  'extremo_izquierdo',
  'portero',
  'carrilero_derecho',
  'mediapunta',
  'segundo_delantero',
  'carrilero_izquierdo',
  'mediocentro',
];

// ---------------------------------------------------------------------------------------
// Club Demo (§16)
// ---------------------------------------------------------------------------------------

interface CategoriaDemo {
  uid: string;
  nombre: string;
  edad_min: number;
  edad_max: number;
  genero: 'masculino' | 'femenino' | 'mixto';
  modalidad: 'F11' | 'F7';
  orden: number;
}

const CATEGORIAS: CategoriaDemo[] = [
  {
    uid: 'alevin',
    nombre: 'Alevín',
    edad_min: 10,
    edad_max: 11,
    genero: 'mixto',
    modalidad: 'F7',
    orden: 1,
  },
  {
    uid: 'infantil',
    nombre: 'Infantil',
    edad_min: 12,
    edad_max: 13,
    genero: 'mixto',
    modalidad: 'F11',
    orden: 2,
  },
  {
    uid: 'cadete-femenino',
    nombre: 'Cadete femenino',
    edad_min: 14,
    edad_max: 15,
    genero: 'femenino',
    modalidad: 'F11',
    orden: 3,
  },
  {
    uid: 'juvenil',
    nombre: 'Juvenil',
    edad_min: 16,
    edad_max: 18,
    genero: 'masculino',
    modalidad: 'F11',
    orden: 4,
  },
];

/** Elemento obligatorio de una lista o mapa (los datos son fijos: si falta, es un error). */
function req<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Dataset demo: falta ${que}`);
  return valor;
}

const categoria = (i: number) => req(CATEGORIAS[i], `la categoría ${i}`);

interface EquipoDemo {
  uid: string;
  nombre: string;
  categoria: CategoriaDemo;
  division: { uid: string; nombre: string; nivel: number };
  jugadores: number;
  sistema: string;
}

const EQUIPOS: EquipoDemo[] = [
  {
    uid: 'alevin-a',
    nombre: 'Alevín A',
    categoria: categoria(0),
    division: { uid: 'alevin-primera', nombre: 'Primera Alevín', nivel: 1 },
    jugadores: 16,
    sistema: 'predef-f7-1-3-2-1',
  },
  {
    uid: DEMO_TEAM_ID,
    nombre: 'Infantil Preferente',
    categoria: categoria(1),
    division: { uid: 'infantil-preferente-liga', nombre: 'Preferente', nivel: 1 },
    jugadores: 18,
    sistema: 'predef-f11-1-4-3-3',
  },
  {
    uid: 'cadete-femenino-a',
    nombre: 'Cadete Femenino A',
    categoria: categoria(2),
    division: { uid: 'cadete-autonomica', nombre: 'Liga Autonómica', nivel: 1 },
    jugadores: 17,
    sistema: 'predef-f11-1-4-4-2',
  },
  {
    uid: 'juvenil-a',
    nombre: 'Juvenil A',
    categoria: categoria(3),
    division: { uid: 'juvenil-nacional', nombre: 'Liga Nacional', nivel: 1 },
    jugadores: 18,
    sistema: 'predef-f11-1-4-2-3-1',
  },
];

interface PersonaDemo {
  uid: string;
  user_uid: string | null;
  email?: string;
  nombre: string;
  apellidos: string;
  roles: Rol[];
  familiares_uids: string[];
  tutelados_uids: string[];
  numero_camiseta?: number;
  posicion_habitual?: Posicion;
  pie_dominante?: 'derecho' | 'izquierdo' | 'ambos';
  equipo_uid?: string | null;
  fecha_nacimiento?: Date;
}

/** Club Demo: 4 categorías, 4 equipos de 16–18 jugadores, staff, familias, recursos y sistemas. */
export function buildDemoDataset(now: Date = new Date()): Dataset {
  const c = DEMO_CLUB_ID;
  const a = audit(now);
  const docs: Record<string, DocData> = {};
  const users: DemoUser[] = [];

  const usuario = (uid: string, email: string, nombre: string, apellidos: string) => {
    users.push({ uid, email, password: DEMO_PASSWORD, nombre, apellidos });
    return uid;
  };

  // Club, código y temporadas
  docs[club(c)] = {
    nombre: 'Club Demo',
    nombre_corto: 'Demo',
    codigo_invitacion: DEMO_CODE,
    email: 'info@clubdemo.test',
    telefono: '+34 600 000 000',
    direccion: 'Calle del Fútbol 1, Madrid',
    equipaciones: {
      principal: { camiseta: '#0B2A4A', pantalon: '#FFFFFF', medias: '#0B2A4A' },
      secundaria: { camiseta: '#FACC15', pantalon: '#0B2A4A', medias: '#FACC15' },
    },
    configuracion: {
      max_jugadores_equipo: 25,
      amarillas_para_sancion: 5,
      partidos_sancion_roja: 1,
      horas_cierre_convocatoria: 0,
    },
    temporada_activa_uid: TEMPORADA_ACTIVA,
    ...a,
  };
  docs[`codigos_invitacion/${DEMO_CODE}`] = {
    club_uid: c,
    club_nombre: 'Club Demo',
    creado_por: 'seed',
    creado_en: now,
  };
  docs[club(c, `temporadas/${TEMPORADA_ANTERIOR}`)] = {
    nombre: '2024/25',
    slug: TEMPORADA_ANTERIOR,
    fecha_inicio: new Date(2024, 6, 1, 12),
    fecha_fin: new Date(2025, 5, 30, 12),
    estado: 'cerrada',
    es_activa: false,
    ...a,
  };
  docs[club(c, `temporadas/${TEMPORADA_ACTIVA}`)] = {
    nombre: '2025/26',
    slug: TEMPORADA_ACTIVA,
    fecha_inicio: new Date(2025, 6, 1, 12),
    fecha_fin: new Date(2026, 5, 30, 12),
    estado: 'abierta',
    es_activa: true,
    ...a,
  };

  for (const cat of CATEGORIAS) {
    const { uid, ...rest } = cat;
    docs[club(c, `categorias/${uid}`)] = { ...rest, ...a };
  }

  for (const s of sistemasPredefinidos())
    docs[club(c, `sistemas_juego/${s.id}`)] = { ...s.data, ...a };

  const recursos = [
    { uid: 'campo-1', tipo: 'campo', nombre: 'Campo 1 (F11)', ubicacion: 'Ciudad deportiva' },
    { uid: 'campo-2', tipo: 'campo', nombre: 'Campo 2 (F7)', ubicacion: 'Ciudad deportiva' },
    { uid: 'vestuario-a', tipo: 'vestuario', nombre: 'Vestuario A' },
    { uid: 'vestuario-b', tipo: 'vestuario', nombre: 'Vestuario B' },
    {
      uid: 'arbitro-colegiado',
      tipo: 'arbitro',
      nombre: 'Árbitro colegiado',
      notas: 'Reservar con 72 h',
    },
    { uid: 'material-balones', tipo: 'material', nombre: 'Balones y conos' },
  ];
  for (const { uid, ...r } of recursos)
    docs[club(c, `recursos/${uid}`)] = { ...r, es_activo: true, ...a };

  // Personas con cuenta (§16)
  const personas = new Map<string, PersonaDemo>();
  const persona = (p: PersonaDemo) => personas.set(p.uid, p);

  persona({
    uid: 'p-coordinador',
    user_uid: usuario('demo-coordinador', 'coordinador@demo.com', 'Carmen', 'Ortega Ruiz'),
    email: 'coordinador@demo.com',
    nombre: 'Carmen',
    apellidos: 'Ortega Ruiz',
    roles: ['coordinador'],
    familiares_uids: [],
    tutelados_uids: [],
  });
  persona({
    uid: 'p-multirol',
    user_uid: usuario('demo-multirol', 'multirol@demo.com', 'Miguel', 'Sanz Vidal'),
    email: 'multirol@demo.com',
    nombre: 'Miguel',
    apellidos: 'Sanz Vidal',
    roles: ['coordinador', 'entrenador'],
    familiares_uids: [],
    tutelados_uids: [],
  });

  // Staff: el del equipo demo tiene cuenta; el resto, no.
  const staff: Record<string, { entrenador: string; ayudante: string }> = {};
  EQUIPOS.forEach((e, i) => {
    const esDemo = e.uid === DEMO_TEAM_ID;
    const entrenador = esDemo
      ? 'p-entrenador'
      : e.uid === 'juvenil-a'
        ? 'p-multirol'
        : `p-entrenador-${e.uid}`;
    const ayudante = esDemo ? 'p-ayudante' : `p-ayudante-${e.uid}`;
    if (!personas.has(entrenador)) {
      const n = nombreDe(100 + i);
      persona({
        uid: entrenador,
        user_uid: esDemo
          ? usuario('demo-entrenador', 'entrenador@demo.com', 'Javier', 'Molina Castro')
          : null,
        email: esDemo ? 'entrenador@demo.com' : undefined,
        nombre: esDemo ? 'Javier' : n.nombre,
        apellidos: esDemo ? 'Molina Castro' : n.apellidos,
        roles: ['entrenador'],
        familiares_uids: [],
        tutelados_uids: [],
      });
    }
    const n = nombreDe(200 + i);
    persona({
      uid: ayudante,
      user_uid: esDemo
        ? usuario('demo-ayudante', 'ayudante@demo.com', 'Elena', 'Prieto Gil')
        : null,
      email: esDemo ? 'ayudante@demo.com' : undefined,
      nombre: esDemo ? 'Elena' : n.nombre,
      apellidos: esDemo ? 'Prieto Gil' : n.apellidos,
      roles: ['ayudante'],
      familiares_uids: [],
      tutelados_uids: [],
    });
    staff[e.uid] = { entrenador, ayudante };
  });

  // Jugadores (fechas dentro del rango de su categoría en 2025/26) y familias.
  const plantillas: Record<string, string[]> = {};
  let indice = 0;
  for (const e of EQUIPOS) {
    plantillas[e.uid] = [];
    for (let n = 1; n <= e.jugadores; n++) {
      const uid = `p-${e.uid}-${String(n).padStart(2, '0')}`;
      const esJugador1 = e.uid === DEMO_TEAM_ID && n === 1;
      const esJugador2 = e.uid === DEMO_TEAM_ID && n === 2;
      const nombre = esJugador1
        ? { nombre: 'Lucas', apellidos: 'Herrera Vega' }
        : esJugador2
          ? { nombre: 'Irene', apellidos: 'Campos Rey' }
          : nombreDe(indice);
      const edad = e.categoria.edad_min + (n % (e.categoria.edad_max - e.categoria.edad_min + 1));
      persona({
        uid,
        user_uid: esJugador1
          ? usuario('demo-jugador1', 'jugador1@demo.com', nombre.nombre, nombre.apellidos)
          : esJugador2
            ? usuario('demo-jugador2', 'jugador2@demo.com', nombre.nombre, nombre.apellidos)
            : null,
        email: esJugador1 ? 'jugador1@demo.com' : esJugador2 ? 'jugador2@demo.com' : undefined,
        ...nombre,
        roles: ['jugador'],
        familiares_uids: [],
        tutelados_uids: [],
        numero_camiseta: n,
        posicion_habitual: POSICIONES_PLANTILLA[(n - 1) % POSICIONES_PLANTILLA.length],
        pie_dominante: n % 5 === 0 ? 'izquierdo' : n % 7 === 0 ? 'ambos' : 'derecho',
        equipo_uid: e.uid,
        fecha_nacimiento: new Date(2025 - edad, (n * 2) % 12, 10 + (n % 15), 12),
      });
      req(plantillas[e.uid], e.uid).push(uid);
      indice++;
    }
  }

  // Familias: familiar1 → jugador1 (y su hermana de alevín), familiar2 → jugador2; además, un
  // familiar sin cuenta por cada tres jugadores.
  const vincular = (familiar: string, jugador: string) => {
    req(personas.get(familiar), familiar).tutelados_uids.push(jugador);
    req(personas.get(jugador), jugador).familiares_uids.push(familiar);
  };
  persona({
    uid: 'p-familiar1',
    user_uid: usuario('demo-familiar1', 'familiar1@demo.com', 'Rosa', 'Vega Martín'),
    email: 'familiar1@demo.com',
    nombre: 'Rosa',
    apellidos: 'Vega Martín',
    roles: ['familiar'],
    familiares_uids: [],
    tutelados_uids: [],
  });
  persona({
    uid: 'p-familiar2',
    user_uid: usuario('demo-familiar2', 'familiar2@demo.com', 'Antonio', 'Campos León'),
    email: 'familiar2@demo.com',
    nombre: 'Antonio',
    apellidos: 'Campos León',
    roles: ['familiar'],
    familiares_uids: [],
    tutelados_uids: [],
  });
  vincular('p-familiar1', `p-${DEMO_TEAM_ID}-01`);
  vincular('p-familiar1', 'p-alevin-a-01');
  vincular('p-familiar2', `p-${DEMO_TEAM_ID}-02`);
  let f = 0;
  for (const e of EQUIPOS) {
    for (const j of req(plantillas[e.uid], e.uid)) {
      if (req(personas.get(j), j).familiares_uids.length > 0 || f++ % 3 !== 0) continue;
      const fam = `p-fam-${j.slice(2)}`;
      const jug = req(personas.get(j), j);
      persona({
        uid: fam,
        user_uid: null,
        nombre: nombreDe(300 + f).nombre,
        apellidos: jug.apellidos,
        roles: ['familiar'],
        familiares_uids: [],
        tutelados_uids: [],
      });
      vincular(fam, j);
    }
  }

  // Divisiones y equipos de las dos temporadas (la anterior, con la misma estructura).
  const equiposActivos: {
    uid: string;
    entrenador_principal_uid?: string;
    entrenadores_uids: string[];
    ayudantes_uids: string[];
    jugadores_uids: string[];
    es_activo: boolean;
  }[] = [];
  for (const t of [TEMPORADA_ANTERIOR, TEMPORADA_ACTIVA]) {
    const anterior = t === TEMPORADA_ANTERIOR;
    for (const e of EQUIPOS) {
      const divisionUid = anterior ? `${t}--${e.division.uid}` : e.division.uid;
      const equipoUid = anterior ? `${t}--${e.uid}` : e.uid;
      docs[club(c, `divisiones/${divisionUid}`)] = {
        temporada_uid: t,
        categoria_uid: e.categoria.uid,
        nombre: e.division.nombre,
        nivel: e.division.nivel,
        es_activa: !anterior,
        ...a,
      };
      const s = req(staff[e.uid], `el staff de ${e.uid}`);
      const plantilla = req(plantillas[e.uid], e.uid);
      const equipo = {
        temporada_uid: t,
        categoria_uid: e.categoria.uid,
        division_uid: divisionUid,
        nombre: e.nombre,
        entrenador_principal_uid: s.entrenador,
        entrenadores_uids: [s.entrenador],
        ayudantes_uids: [s.ayudante],
        // La temporada anterior conserva la mitad de la plantilla (filtro «equipo anterior»).
        jugadores_uids: anterior ? plantilla.filter((_, i) => i % 2 === 0) : [...plantilla],
        sistema_juego_uid: e.sistema,
        es_activo: true,
      };
      docs[club(c, `equipos/${equipoUid}`)] = { ...equipo, ...a };
      if (!anterior) equiposActivos.push({ uid: equipoUid, ...equipo });
    }
  }

  // Personas, datos privados, miembros y perfiles de usuario.
  for (const p of personas.values()) {
    const { fecha_nacimiento, ...basicos } = p;
    docs[club(c, `personas/${p.uid}`)] = {
      ...Object.fromEntries(Object.entries(basicos).filter(([, v]) => v !== undefined)),
      estado: 'activo',
      bloqueado: false,
      ...a,
    };
    if (fecha_nacimiento) {
      const tutor = p.familiares_uids[0] ?? 'p-coordinador';
      docs[club(c, `personas/${p.uid}/privado/datos`)] = {
        fecha_nacimiento,
        contacto_emergencia: { nombre: 'Familia', telefono: '+34 600 111 222' },
        consentimiento: { otorgado_por: tutor, fecha: new Date(2025, 6, 1, 12), version: '2025-1' },
        ...a,
      };
    }
    if (p.user_uid) {
      const miembro = computeMembership({
        persona: { ...p, estado: 'activo', bloqueado: false },
        equipos: equiposActivos,
        estadoActual: 'activo',
      });
      docs[club(c, `miembros/${p.user_uid}`)] = { ...miembro, ...a };
      const usuarioDemo = req(
        users.find((u) => u.uid === p.user_uid),
        `el usuario ${p.user_uid}`,
      );
      docs[`users/${p.user_uid}`] = {
        email: usuarioDemo.email,
        nombre: usuarioDemo.nombre,
        apellidos: usuarioDemo.apellidos,
        idioma: null,
        tema: 'system',
        club_ids: [c],
        club_activo_uid: c,
        rol_activo: p.roles[0],
        perfil_completo: true,
        email_verificado: true,
        biometria_activada: false,
        preferencias_notificacion: PREFERENCIAS,
        creado_en: now,
        actualizado_en: now,
      };
    }
  }

  Object.assign(
    docs,
    calendarioDemo(
      now,
      { fecha_inicio: new Date(2025, 6, 1, 12), fecha_fin: new Date(2026, 5, 30, 12) },
      a,
      plantillas[DEMO_TEAM_ID] ?? [],
    ),
    partidoJugadoDemo(
      now,
      { fecha_inicio: new Date(2025, 6, 1, 12), fecha_fin: new Date(2026, 5, 30, 12) },
      a,
    ),
  );

  // Una lesión en recuperación con seguimiento (Fase 6, QA SA-02).
  const lesionado = `p-${DEMO_TEAM_ID}-05`;
  docs[club(c, 'salud/demo-lesion-1')] = {
    jugador_uid: lesionado,
    equipo_uid: DEMO_TEAM_ID,
    tipo: 'lesion',
    zona: 'isquiotibiales_der', // código de la lista de zonas (BL-15)
    gravedad: 'moderada',
    descripcion: 'Sobrecarga en el sprint final del partido.',
    fecha_inicio: sumarDias(inicioDelDia(now), -10),
    fecha_alta_prevista: sumarDias(inicioDelDia(now), 10),
    estado: 'en_recuperacion',
    reportado_por: 'p-entrenador',
    revisada: true,
    ...a,
  };
  // Su resumen de disponibilidad para el staff de otros equipos (BL-14). En la app lo mantiene
  // una función al escribir la salud; el seed no la ejecuta.
  docs[club(c, `disponibilidad/${lesionado}`)] = {
    jugador_uid: lesionado,
    lesion_activa: true,
    actualizado_en: now,
  };
  [
    { id: 'seg-1', dias: -8, nota: 'Reposo y hielo', progreso_pct: 20 },
    { id: 'seg-2', dias: -4, nota: 'Fisioterapia y carrera suave', progreso_pct: 50 },
  ].forEach((sg) => {
    docs[club(c, `salud/demo-lesion-1/seguimiento/${sg.id}`)] = {
      fecha: sumarDias(inicioDelDia(now), sg.dias),
      nota: sg.nota,
      progreso_pct: sg.progreso_pct,
      registrado_por: 'p-entrenador',
      ...a,
    };
  });

  docs[club(c, 'auditoria/seed-alta-club')] = {
    actor_uid: 'demo-coordinador',
    accion: 'alta_club',
    entidad: 'club',
    entidad_uid: c,
    resumen: 'Club Demo (datos de demostración)',
    timestamp: now,
  };

  return { users, docs, files: documentosMedicosDemo(c, now, a, docs) };
}

// ---------------------------------------------------------------------------------------
// Documentos médicos demo (Fase 10, QA DM-01…): PDF de una página y sus metadatos
// ---------------------------------------------------------------------------------------

/** Texto ASCII para un PDF con la fuente estándar (sin tildes y con paréntesis escapados). */
function textoPdf(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/[\\()]/g, (c) => `\\${c}`);
}

/** PDF mínimo válido (una página A4 con el título), determinista y en ASCII. */
export function pdfDemo(titulo: string): string {
  const contenido = [
    'BT /F1 20 Tf 72 760 Td (Club Demo) Tj',
    `0 -36 Td /F1 16 Tf (${textoPdf(titulo)}) Tj`,
    '0 -28 Td /F1 11 Tf (Documento de demostracion: no tiene validez medica.) Tj ET',
  ].join('\n');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R ' +
      '/Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objetos.map((o, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}

/**
 * Lucas (jugador1) tiene un reconocimiento a punto de caducar y una autorización caducada,
 * subidos por su familia; Irene (jugador2), el seguro vigente que subió la coordinación.
 */
function documentosMedicosDemo(
  c: string,
  now: Date,
  a: DocData,
  docs: Record<string, DocData>,
): Record<string, DemoFile> {
  const hoy = inicioDelDia(now);
  const files: Record<string, DemoFile> = {};
  const lista = [
    {
      id: 'demo-doc-reconocimiento',
      jugador: `p-${DEMO_TEAM_ID}-01`,
      tipo: 'reconocimiento',
      nombre: 'Reconocimiento médico deportivo',
      fecha: -340,
      caduca: 20,
      subidoPor: 'p-familiar1',
    },
    {
      id: 'demo-doc-autorizacion',
      jugador: `p-${DEMO_TEAM_ID}-01`,
      tipo: 'autorizacion',
      nombre: 'Autorización del torneo de Navidad',
      fecha: -60,
      caduca: -5,
      subidoPor: 'p-familiar1',
    },
    {
      id: 'demo-doc-seguro',
      jugador: `p-${DEMO_TEAM_ID}-02`,
      tipo: 'seguro',
      nombre: 'Seguro deportivo 2025/26',
      fecha: -120,
      caduca: 200,
      subidoPor: 'p-coordinador',
    },
  ];
  for (const d of lista) {
    const ruta = `clubs/${c}/medico/${d.jugador}/${d.id}`;
    const contenido = pdfDemo(d.nombre);
    files[ruta] = { contentType: 'application/pdf', contenido };
    docs[club(c, `documentos_medicos/${d.id}`)] = {
      jugador_uid: d.jugador,
      equipo_uid: DEMO_TEAM_ID,
      tipo: d.tipo,
      nombre: d.nombre,
      storage_path: ruta,
      content_type: 'application/pdf',
      tamano_bytes: contenido.length,
      fecha_documento: sumarDias(hoy, d.fecha),
      caduca_en: sumarDias(hoy, d.caduca),
      subido_por: d.subidoPor,
      ...a,
    };
  }
  return files;
}

// ---------------------------------------------------------------------------------------
// Calendario demo (Fase 4): entrenamientos y partidos de las próximas semanas
// ---------------------------------------------------------------------------------------

/** Semanas de calendario que genera el seed. */
export const SEMANAS_CALENDARIO_DEMO = 4;

export interface HorarioDemo {
  /** Días de entrenamiento (0 = lunes). */
  dias: number[];
  hora: [number, number];
  campo: string;
  /** Partido del sábado: hora, local o visitante y rivales por semana. */
  partido: { hora: [number, number]; local: boolean; rivales: string[] };
}

/** Horarios sin solapes de campo ni de staff (los comprueba seed-demo.test). */
export const HORARIOS: Record<string, HorarioDemo> = {
  'alevin-a': {
    dias: [0, 2],
    hora: [17, 30],
    campo: 'campo-2',
    partido: {
      hora: [10, 0],
      local: true,
      rivales: ['CD Ribera', 'UD Norte', 'Atlético Sur', 'CF Vega'],
    },
  },
  [DEMO_TEAM_ID]: {
    dias: [1, 3],
    hora: [18, 0],
    campo: 'campo-1',
    partido: {
      hora: [10, 0],
      local: true,
      rivales: ['Real Oeste', 'CD Lago', 'SD Puerto', 'CF Alameda'],
    },
  },
  'cadete-femenino-a': {
    dias: [0, 2],
    hora: [18, 0],
    campo: 'campo-1',
    partido: {
      hora: [12, 0],
      local: true,
      rivales: ['UD Sierra', 'CD Valle', 'Club Río', 'AD Centro'],
    },
  },
  'juvenil-a': {
    dias: [1, 3],
    hora: [19, 30],
    campo: 'campo-1',
    partido: {
      hora: [17, 0],
      local: false,
      rivales: ['CF Montaña', 'UD Costa', 'CD Llano', 'Racing Este'],
    },
  },
};

export const ymd = (d: Date) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/**
 * Primer día con eventos (hoy o el límite de la temporada) y el lunes de su semana. Si `now`
 * cae fuera de la temporada, el calendario se genera en sus últimas semanas.
 */
export function semanasCalendario(now: Date, temporada: { fecha_inicio: Date; fecha_fin: Date }) {
  const inicioTemporada = inicioDelDia(temporada.fecha_inicio);
  const finTemporada = inicioDelDia(temporada.fecha_fin);
  const limite = sumarDias(finTemporada, -7 * SEMANAS_CALENDARIO_DEMO + 1);
  let desde = inicioDelDia(now);
  if (desde < inicioTemporada) desde = inicioTemporada;
  if (desde > limite) desde = limite;
  const lunes = sumarDias(desde, -((desde.getDay() + 6) % 7));
  return { inicioTemporada, finTemporada, desde, lunes };
}

/**
 * Eventos programados de las `SEMANAS_CALENDARIO_DEMO` semanas que empiezan el lunes de la
 * semana de `now` (solo desde hoy), dentro de la temporada activa. Si `now` cae fuera de la
 * temporada, se generan en sus últimas semanas. Cada evento lleva su documento de `agenda`.
 */
export function calendarioDemo(
  now: Date,
  temporada: { fecha_inicio: Date; fecha_fin: Date },
  a: DocData,
  /** Plantilla del equipo demo: su primer partido llega con la convocatoria publicada. */
  plantillaDemo: readonly string[] = [],
): Record<string, DocData> {
  const docs: Record<string, DocData> = {};
  const { desde, lunes, finTemporada } = semanasCalendario(now, temporada);
  const c = DEMO_CLUB_ID;

  for (const [equipoUid, h] of Object.entries(HORARIOS)) {
    for (let semana = 0; semana < SEMANAS_CALENDARIO_DEMO; semana++) {
      for (const dia of h.dias) {
        const fecha = sumarDias(lunes, semana * 7 + dia);
        if (fecha < desde || fecha > finTemporada) continue;
        const inicio = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), ...h.hora);
        const fin = new Date(inicio.getTime() + 90 * 60_000);
        const id = `ent-${equipoUid}-${ymd(fecha)}`;
        docs[club(c, `entrenamientos/${id}`)] = {
          equipo_uid: equipoUid,
          temporada_uid: TEMPORADA_ACTIVA,
          fecha_inicio: inicio,
          fecha_fin: fin,
          lugar: 'Ciudad deportiva',
          recurso_uids: [h.campo],
          titulo: dia === h.dias[0] ? 'Técnica y rondos' : 'Táctica y partido reducido',
          estado: 'programado',
          ...a,
        };
        docs[club(c, `agenda/${claveAgenda('entrenamiento', id)}`)] = {
          evento_tipo: 'entrenamiento',
          evento_uid: id,
          equipo_uid: equipoUid,
          temporada_uid: TEMPORADA_ACTIVA,
          fecha_inicio: inicio,
          fecha_fin: fin,
          recurso_uids: [h.campo],
          cancelado: false,
          ...a,
        };
      }
      const sabado = sumarDias(lunes, semana * 7 + 5);
      if (sabado < desde || sabado > finTemporada) continue;
      const modalidad = equipoUid === 'alevin-a' ? 25 : 45;
      const configuracion = { partes: 2, minutos_por_parte: modalidad };
      const inicio = new Date(
        sabado.getFullYear(),
        sabado.getMonth(),
        sabado.getDate(),
        ...h.partido.hora,
      );
      const recursos = h.partido.local ? [h.campo] : [];
      const id = `par-${equipoUid}-${ymd(sabado)}`;
      const convocar = equipoUid === DEMO_TEAM_ID && semana === 0 && plantillaDemo.length > 0;
      if (convocar) {
        Object.assign(
          docs,
          convocatoriaDemo(id, inicio, h.partido.rivales[0] ?? 'Rival', plantillaDemo, a),
        );
      }
      docs[club(c, `partidos/${id}`)] = {
        ...(convocar ? { convocatoria_uid: `partido_${id}` } : {}),
        equipo_uid: equipoUid,
        temporada_uid: TEMPORADA_ACTIVA,
        rival: h.partido.rivales[semana % h.partido.rivales.length],
        condicion: h.partido.local ? 'local' : 'visitante',
        fecha_inicio: inicio,
        hora_concentracion: new Date(inicio.getTime() - 45 * 60_000),
        lugar: h.partido.local ? 'Ciudad deportiva' : 'Campo del rival',
        recurso_uids: recursos,
        competicion: 'liga',
        jornada: semana + 10,
        configuracion,
        estado: 'programado',
        parte_actual: 0,
        reloj: { segundos_pausados: 0 },
        marcador: { propio: 0, rival: 0 },
        alineacion: [],
        asistencia_validada: false,
        acta_cerrada: false,
        ...a,
      };
      docs[club(c, `agenda/${claveAgenda('partido', id)}`)] = {
        evento_tipo: 'partido',
        evento_uid: id,
        equipo_uid: equipoUid,
        temporada_uid: TEMPORADA_ACTIVA,
        fecha_inicio: inicio,
        fecha_fin: intervaloPartido({ fecha_inicio: inicio, configuracion }).fin,
        recurso_uids: recursos,
        cancelado: false,
        ...a,
      };
    }
  }
  return docs;
}

/** Jugador `n` de la plantilla del equipo demo. */
const jugadorDemo = (n: number) => `p-${DEMO_TEAM_ID}-${String(n).padStart(2, '0')}`;

/**
 * Partido ya jugado del equipo demo (Fase 7, QA PV-06): el sábado anterior al calendario, con
 * el acta cerrada, alineación 1-4-3-3 (sin el lesionado, el 5), incidencias (2-1 con una
 * sustitución, una amarilla y una roja), asistencia, las `estadisticas_jugador` y la sanción
 * que calcula el dominio, igual que el cierre de acta de la app.
 */
export function partidoJugadoDemo(
  now: Date,
  temporada: { fecha_inicio: Date; fecha_fin: Date },
  a: DocData,
): Record<string, DocData> {
  const { inicioTemporada, lunes } = semanasCalendario(now, temporada);
  const sabado = sumarDias(lunes, -2);
  if (sabado < inicioTemporada) return {};
  const c = DEMO_CLUB_ID;
  const id = `par-${DEMO_TEAM_ID}-${ymd(sabado)}`;
  const base = `partidos/${id}`;
  const inicio = new Date(sabado.getFullYear(), sabado.getMonth(), sabado.getDate(), 10, 0);
  const t = (min: number) => new Date(inicio.getTime() + min * 60_000);
  const configuracion = { partes: 2, minutos_por_parte: 45 };
  const sistemaId = 'predef-f11-1-4-3-3';
  const sistema = req(
    sistemasPredefinidos().find((s) => s.id === sistemaId),
    sistemaId,
  ).data;

  const titulares = [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12];
  const reservas = [13, 14, 15, 16];
  const alineacion: EntradaAlineacion[] = [
    ...titulares.map((n, i) => ({
      jugador_uid: jugadorDemo(n),
      numero_camiseta: n,
      posicion: req(sistema.posiciones[i], `puesto ${i}`).posicion,
      es_titular: true,
      orden: i,
    })),
    ...reservas.map((n, i) => ({
      jugador_uid: jugadorDemo(n),
      numero_camiseta: n,
      posicion: req(POSICIONES_PLANTILLA[(n - 1) % POSICIONES_PLANTILLA.length], `posición ${n}`),
      es_titular: false,
      orden: i,
    })),
  ];
  const convocados = alineacion.map((x) => x.jugador_uid);

  type IncidenciaDemo = Pick<
    IncidenciaPartido,
    'uid' | 'tipo' | 'parte' | 'minuto' | 'registrado_en'
  > &
    Partial<IncidenciaPartido>;
  const crudas: IncidenciaDemo[] = [
    { uid: 'inicio-parte-1', tipo: 'inicio_parte', parte: 1, minuto: 0, registrado_en: t(0) },
    {
      uid: 'inc-01',
      tipo: 'gol',
      parte: 1,
      minuto: 18,
      registrado_en: t(18),
      jugador_uid: jugadorDemo(11),
      asistencia_uid: jugadorDemo(9),
    },
    {
      uid: 'inc-02',
      tipo: 'amarilla',
      parte: 1,
      minuto: 25,
      registrado_en: t(25),
      jugador_uid: jugadorDemo(3),
    },
    {
      uid: 'fin-parte-1',
      tipo: 'fin_parte',
      parte: 1,
      minuto: 45,
      minuto_anadido: 1,
      registrado_en: t(46),
    },
    { uid: 'inicio-parte-2', tipo: 'inicio_parte', parte: 2, minuto: 45, registrado_en: t(60) },
    {
      uid: 'inc-03',
      tipo: 'sustitucion',
      parte: 2,
      minuto: 60,
      registrado_en: t(75),
      sale_uid: jugadorDemo(9),
      entra_uid: jugadorDemo(14),
    },
    {
      uid: 'inc-04',
      tipo: 'gol',
      equipo: 'rival',
      parte: 2,
      minuto: 63,
      registrado_en: t(78),
      dorsal_rival: 7,
    },
    {
      uid: 'inc-05',
      tipo: 'gol',
      parte: 2,
      minuto: 78,
      registrado_en: t(93),
      jugador_uid: jugadorDemo(14),
      asistencia_uid: jugadorDemo(11),
    },
    {
      uid: 'inc-06',
      tipo: 'roja',
      parte: 2,
      minuto: 85,
      registrado_en: t(100),
      jugador_uid: jugadorDemo(4),
    },
    {
      uid: 'fin-parte-2',
      tipo: 'fin_parte',
      parte: 2,
      minuto: 90,
      minuto_anadido: 3,
      registrado_en: t(108),
    },
  ];
  const incidencias: IncidenciaPartido[] = crudas.map((i) => ({
    equipo: 'propio',
    minuto_anadido: 0,
    anulada: false,
    ...i,
  }));

  const stats = estadisticasPartido({ alineacion, incidencias, convocados, configuracion });
  const sanciones = sancionesDelPartido(stats, new Map(), {
    amarillas_para_sancion: 5,
    partidos_sancion_roja: 1,
  });

  const docs: Record<string, DocData> = {
    [club(c, base)]: {
      equipo_uid: DEMO_TEAM_ID,
      temporada_uid: TEMPORADA_ACTIVA,
      rival: 'UD Atalaya',
      condicion: 'local',
      fecha_inicio: inicio,
      hora_concentracion: t(-45),
      lugar: 'Ciudad deportiva',
      recurso_uids: ['campo-1'],
      competicion: 'liga',
      jornada: 9,
      configuracion,
      estado: 'finalizado',
      parte_actual: 2,
      reloj: { parte_iniciada_en: t(60), pausado_desde: t(108), segundos_pausados: 0 },
      marcador: { propio: 2, rival: 1 },
      sistema_juego_uid: sistemaId,
      alineacion,
      asistencia_validada: true,
      // Estado de cada convocado sin motivos, para las estadísticas (Fase 8, ADR-0055).
      asistencia_resumen: Object.fromEntries(convocados.map((j) => [j, 'presente'])),
      acta_cerrada: true,
      acta_cerrada_en: t(115),
      acta_cerrada_por: 'p-entrenador',
      ...a,
    },
    [club(c, `agenda/${claveAgenda('partido', id)}`)]: {
      evento_tipo: 'partido',
      evento_uid: id,
      equipo_uid: DEMO_TEAM_ID,
      temporada_uid: TEMPORADA_ACTIVA,
      fecha_inicio: inicio,
      fecha_fin: intervaloPartido({ fecha_inicio: inicio, configuracion }).fin,
      recurso_uids: ['campo-1'],
      cancelado: false,
      ...a,
    },
    [club(c, `auditoria/seed-acta-${id}`)]: {
      actor_uid: 'demo-entrenador',
      accion: 'cierre_acta',
      entidad: 'partido',
      entidad_uid: id,
      resumen: 'UD Atalaya: 2-1',
      timestamp: t(115),
    },
  };
  for (const { uid, ...inc } of incidencias) {
    docs[club(c, `${base}/incidencias/${uid}`)] = {
      ...Object.fromEntries(Object.entries(inc).filter(([, v]) => v !== undefined)),
      equipo_uid: DEMO_TEAM_ID,
      registrado_por: 'p-entrenador',
      ...a,
    };
  }
  for (const j of convocados) {
    docs[club(c, `${base}/asistencia/${j}`)] = {
      equipo_uid: DEMO_TEAM_ID,
      estado: 'presente',
      registrado_por: 'p-entrenador',
      registrado_en: t(-30),
      ...a,
    };
  }
  for (const e of stats) {
    docs[club(c, `${base}/estadisticas_jugador/${e.jugador_uid}`)] = {
      ...e,
      equipo_uid: DEMO_TEAM_ID,
      ...a,
    };
  }
  for (const sa of sanciones) {
    docs[club(c, `sanciones/${idSancion(id, sa.jugador_uid, sa.motivo)}`)] = {
      ...sa,
      equipo_uid: DEMO_TEAM_ID,
      origen_partido_uid: id,
      ...a,
    };
  }
  return docs;
}

/**
 * Convocatoria publicada (Fase 5) con respuestas variadas: confirman del 3.º al 8.º, el 9.º
 * no puede (estudios) y el resto, incluidos `jugador1` y el tutelado de `familiar1`, siguen
 * pendientes para probar la confirmación (QA CV-03).
 */
export function convocatoriaDemo(
  partidoId: string,
  inicio: Date,
  rival: string,
  plantilla: readonly string[],
  a: DocData,
): Record<string, DocData> {
  const c = DEMO_CLUB_ID;
  const convId = `partido_${partidoId}`;
  const docs: Record<string, DocData> = {
    [club(c, `convocatorias/${convId}`)]: {
      evento_tipo: 'partido',
      evento_uid: partidoId,
      equipo_uid: DEMO_TEAM_ID,
      temporada_uid: TEMPORADA_ACTIVA,
      titulo: rival,
      mensaje: 'Concentración 45 min antes con las dos equipaciones.',
      fecha_evento: inicio,
      lugar: 'Ciudad deportiva',
      estado: 'publicada',
      jugadores_uids: [...plantilla],
      jugadores_externos_uids: [],
      cierre_respuestas_en: inicio,
      publicada_en: a.creado_en,
      notificacion_fallida_uids: [],
      ...a,
    },
  };
  plantilla.forEach((jugador, i) => {
    const estado = i >= 2 && i <= 7 ? 'confirmada' : i === 8 ? 'rechazada' : 'pendiente';
    docs[club(c, `convocatorias/${convId}/respuestas/${jugador}`)] = {
      equipo_uid: DEMO_TEAM_ID,
      jugador_uid: jugador,
      estado,
      ...(estado === 'rechazada' ? { motivo: 'estudios', comentario: 'Examen final' } : {}),
      respondido_por: estado === 'pendiente' ? null : jugador,
      respondido_en: estado === 'pendiente' ? null : a.creado_en,
      ...a,
    };
  });
  return docs;
}

// ---------------------------------------------------------------------------------------
// Estructura mínima (init-firestore)
// ---------------------------------------------------------------------------------------

/** Club inicial con el coordinador de §16, la temporada en curso y los sistemas predefinidos. */
export function buildInitDataset(now: Date = new Date()): Dataset {
  const c = INIT_CLUB_ID;
  const a = audit(now);
  const uid = 'demo-coordinador-inicial';
  const temporada = sugerirTemporada([], now);
  const slug = temporada.nombre.replace('/', '-');
  const docs: Record<string, DocData> = {
    [club(c)]: {
      nombre: 'Mi club',
      nombre_corto: 'Mi club',
      codigo_invitacion: INIT_CODE,
      configuracion: {
        max_jugadores_equipo: 25,
        amarillas_para_sancion: 5,
        partidos_sancion_roja: 1,
        horas_cierre_convocatoria: 0,
      },
      temporada_activa_uid: slug,
      ...a,
    },
    [`codigos_invitacion/${INIT_CODE}`]: {
      club_uid: c,
      club_nombre: 'Mi club',
      creado_por: 'seed',
      creado_en: now,
    },
    [club(c, `temporadas/${slug}`)]: {
      nombre: temporada.nombre,
      slug,
      fecha_inicio: temporada.fecha_inicio,
      fecha_fin: temporada.fecha_fin,
      estado: 'abierta',
      es_activa: true,
      ...a,
    },
    [club(c, 'personas/p-coordinador')]: {
      user_uid: uid,
      email: INIT_EMAIL,
      nombre: 'Coordinación',
      apellidos: 'Demo',
      roles: ['coordinador'],
      estado: 'activo',
      bloqueado: false,
      familiares_uids: [],
      tutelados_uids: [],
      ...a,
    },
    [club(c, `miembros/${uid}`)]: {
      ...computeMembership({
        persona: {
          uid: 'p-coordinador',
          roles: ['coordinador'],
          estado: 'activo',
          bloqueado: false,
          tutelados_uids: [],
        },
        equipos: [],
      }),
      ...a,
    },
    [`users/${uid}`]: {
      email: INIT_EMAIL,
      nombre: 'Coordinación',
      apellidos: 'Demo',
      idioma: null,
      tema: 'system',
      club_ids: [c],
      club_activo_uid: c,
      rol_activo: 'coordinador',
      perfil_completo: true,
      email_verificado: true,
      biometria_activada: false,
      preferencias_notificacion: PREFERENCIAS,
      creado_en: now,
      actualizado_en: now,
    },
  };
  for (const s of sistemasPredefinidos())
    docs[club(c, `sistemas_juego/${s.id}`)] = { ...s.data, ...a };
  return {
    users: [
      {
        uid,
        email: INIT_EMAIL,
        password: INIT_PASSWORD,
        nombre: 'Coordinación',
        apellidos: 'Demo',
      },
    ],
    docs,
  };
}
