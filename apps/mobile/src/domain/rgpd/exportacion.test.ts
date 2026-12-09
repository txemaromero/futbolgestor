import { describe, expect, it } from 'vitest';

import type { Entrenamiento, Incidencia, Partido } from '../../models';
import {
  aDatoPlano,
  componerExportacion,
  FORMATO_EXPORTACION,
  incidenciasDeJugador,
  nombreFicheroExportacion,
  puedeTenerAsistencia,
  resumenEvento,
  resumirExportacion,
  serializarExportacion,
  type DatosExportacion,
} from './exportacion';

const fecha = new Date(Date.UTC(2026, 11, 5, 10, 30));

const datos: DatosExportacion = {
  perfil: { email: 'ana@test.local' } as DatosExportacion['perfil'],
  dispositivos: [
    {
      uid: 't1',
      expo_push_token: 'ExponentPushToken[secreto]',
      plataforma: 'ios',
      idioma: 'en',
      actualizado_en: fecha,
    },
  ],
  notificaciones: [],
  clubs: [
    {
      club_uid: 'club-a',
      club: { nombre: 'Club A' },
      miembro: null,
      propio: null,
      tutelados: [
        {
          persona_uid: 'p1',
          persona: null,
          privado: null,
          bienestar: [{ formulario: {} as never, ciclo: null }],
          salud: [],
          sanciones: [],
          documentos_medicos: [{} as never, {} as never],
          convocatorias: [
            {
              convocatoria: {} as never,
              respuesta: null,
              asistencia: null,
              estadisticas: null,
              incidencias: [{} as never],
            },
          ],
          eventos: [
            {
              evento: {} as never,
              asistencia: {} as never,
              estadisticas: null,
              incidencias: [{} as never, {} as never],
            },
          ],
        },
      ],
    },
  ],
  no_disponible: ['club-a/p1/salud'],
};

describe('exportar mis datos: formato (§14)', () => {
  it('fechas en ISO, sin `undefined`, en cualquier nivel', () => {
    expect(
      aDatoPlano({ a: fecha, b: undefined, c: [{ d: fecha }], e: null, f: new Date(Number.NaN) }),
    ).toEqual({
      a: '2026-12-05T10:30:00.000Z',
      c: [{ d: '2026-12-05T10:30:00.000Z' }],
      e: null,
      f: null,
    });
  });

  it('el documento lleva formato y fecha, y nunca el token del push', () => {
    const doc = componerExportacion(datos, fecha) as Record<string, unknown>;
    expect(doc).toMatchObject({
      formato: FORMATO_EXPORTACION,
      generado_en: '2026-12-05T10:30:00.000Z',
      cuenta: {
        dispositivos: [
          { plataforma: 'ios', idioma: 'en', actualizado_en: '2026-12-05T10:30:00.000Z' },
        ],
      },
      no_disponible: ['club-a/p1/salud'],
    });
    const texto = serializarExportacion(datos, fecha);
    expect(texto).not.toContain('ExponentPushToken');
    expect(texto.endsWith('\n')).toBe(true);
    expect(JSON.parse(texto)).toEqual(doc);
  });

  it('resumen para el aviso final', () => {
    expect(resumirExportacion(datos)).toEqual({
      clubs: 1,
      jugadores: 1,
      formularios: 1,
      incidencias: 0,
      documentos: 2,
      convocatorias: 1,
      eventos: 1,
      incidenciasPartido: 3,
      notificaciones: 0,
      noDisponibles: 1,
    });
  });

  it('nombre del fichero con la fecha local', () => {
    expect(nombreFicheroExportacion(new Date(2026, 0, 7, 23, 59))).toBe(
      'futbolgestor-mis-datos-2026-01-07.json',
    );
  });
});

const entrenamiento = (cambios: Partial<Entrenamiento> = {}) =>
  ({
    uid: 't1',
    equipo_uid: 'eq-1',
    temporada_uid: '2025-26',
    fecha_inicio: fecha,
    fecha_fin: fecha,
    lugar: 'Campo 1',
    recurso_uids: ['campo-1'],
    estado: 'finalizado',
    titulo: 'Técnica',
    asistencia_resumen: { 'p-ana': 'presente', 'p-otro': 'ausente' },
    ...cambios,
  }) as Entrenamiento;

const partido = (cambios: Partial<Partido> = {}) =>
  ({
    uid: 'm1',
    equipo_uid: 'eq-1',
    temporada_uid: '2025-26',
    rival: 'CD Rival',
    condicion: 'local',
    fecha_inicio: fecha,
    lugar: 'Campo 1',
    competicion: 'liga',
    jornada: 4,
    estado: 'finalizado',
    marcador: { propio: 2, rival: 1 },
    alineacion: [{ jugador_uid: 'p-otro' }],
    asistencia_validada: true,
    ...cambios,
  }) as Partido;

describe('eventos sin convocatoria e incidencias de partido (BL-23)', () => {
  it('del evento sale lo que lo sitúa, nunca el pase de lista ni la alineación', () => {
    expect(resumenEvento('entrenamiento', entrenamiento())).toEqual({
      tipo: 'entrenamiento',
      uid: 't1',
      equipo_uid: 'eq-1',
      temporada_uid: '2025-26',
      fecha_inicio: fecha,
      fecha_fin: fecha,
      lugar: 'Campo 1',
      estado: 'finalizado',
      titulo: 'Técnica',
    });
    const resumen = resumenEvento('partido', partido());
    expect(resumen).toMatchObject({ rival: 'CD Rival', jornada: 4, marcador: { propio: 2 } });
    expect(JSON.stringify(resumen)).not.toContain('p-otro');
  });

  it('solo se busca su asistencia donde puede haberla', () => {
    expect(puedeTenerAsistencia(entrenamiento(), 'p-ana')).toBe(true);
    expect(puedeTenerAsistencia(entrenamiento(), 'p-nuevo')).toBe(false);
    // Sin resumen (eventos antiguos): basta con que se pasara lista.
    const sinResumen = { asistencia_resumen: undefined };
    expect(puedeTenerAsistencia(entrenamiento(sinResumen), 'p-ana')).toBe(false);
    expect(
      puedeTenerAsistencia(entrenamiento({ ...sinResumen, asistencia_registrada_en: fecha }), 'x'),
    ).toBe(true);
    expect(puedeTenerAsistencia(partido(), 'p-ana')).toBe(true);
    expect(puedeTenerAsistencia(partido({ asistencia_validada: false }), 'p-ana')).toBe(false);
  });

  it('incidencias en las que aparece, sin repetir y en el orden del partido', () => {
    const inc = (uid: string, parte: number, minuto: number, campos: Partial<Incidencia>) =>
      ({ uid, parte, minuto, minuto_anadido: 0, ...campos }) as Incidencia;
    const gol = inc('i1', 2, 10, { jugador_uid: 'p-ana' });
    const cambio = inc('i2', 1, 30, { entra_uid: 'p-ana', sale_uid: 'p-otro' });
    const asistencia = inc('i3', 1, 5, { jugador_uid: 'p-otro', asistencia_uid: 'p-ana' });
    const ajena = inc('i4', 1, 1, { jugador_uid: 'p-otro' });
    expect(
      incidenciasDeJugador('p-ana', [gol, cambio, gol, asistencia, ajena]).map((i) => i.uid),
    ).toEqual(['i3', 'i2', 'i1']);
  });
});
