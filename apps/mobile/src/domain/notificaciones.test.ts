import { describe, expect, it } from 'vitest';

import {
  asignacionesDe,
  avisosDeConvocatorias,
  avisosDeEventos,
  cambiosDeAsignacion,
  huellasConvocatorias,
  huellasEventos,
  incidenciasNuevas,
} from './notificaciones';

describe('avisos de asignación (CU-06)', () => {
  const m = (jugador: string[], entrenador: string[] = [], ayudante: string[] = []) => ({
    equipos_jugador: jugador,
    equipos_entrenador: entrenador,
    equipos_ayudante: ayudante,
  });

  it('cuenta altas y bajas en cualquier rol', () => {
    const antes = asignacionesDe(m(['eq-1'], ['eq-2']));
    const despues = asignacionesDe(m(['eq-3'], ['eq-2'], ['eq-4']));
    expect(antes && despues && cambiosDeAsignacion(antes, despues)).toEqual({ altas: 2, bajas: 1 });
  });

  it('sin miembro no hay asignaciones', () => {
    expect(asignacionesDe(null)).toBeNull();
    expect(asignacionesDe(undefined)).toBeNull();
  });
});

describe('avisos de eventos (Journey 2)', () => {
  const ev = (over: Record<string, unknown> = {}) =>
    ({
      uid: 'e1',
      tipo: 'entrenamiento',
      estado: 'programado',
      cambio_importante_en: null,
      actualizado_por: 'u-coach',
      ...over,
    }) as never;

  it('cancelación y cambio de última hora de eventos conocidos; nunca al autor', () => {
    const previas = huellasEventos([ev(), ev({ uid: 'e2', cambio_importante_en: new Date(1000) })]);
    expect(
      avisosDeEventos(
        previas,
        [
          ev({ estado: 'cancelado' }),
          ev({ uid: 'e2', cambio_importante_en: new Date(2000) }),
          ev({ uid: 'nuevo' }),
        ],
        'u-1',
      ).map((a) => `${a.tipo}:${(a.evento as { uid: string }).uid}`),
    ).toEqual(['cancelado:e1', 'cambio:e2']);
    expect(avisosDeEventos(previas, [ev({ estado: 'cancelado' })], 'u-coach')).toEqual([]);
  });
});

describe('avisos de convocatorias (§12)', () => {
  const conv = (uid: string, estado: string, ms: number, por = 'u-coach') =>
    ({ uid, estado, actualizado_en: new Date(ms), actualizado_por: por }) as never;

  it('nueva publicada, editada y cancelada', () => {
    const previas = huellasConvocatorias([conv('a', 'publicada', 1), conv('b', 'publicada', 1)]);
    const avisos = avisosDeConvocatorias(
      previas,
      [
        conv('a', 'publicada', 2),
        conv('b', 'cancelada', 2),
        conv('c', 'publicada', 2),
        conv('d', 'cerrada', 2),
      ],
      'u-1',
    );
    expect(avisos.map((a) => `${a.tipo}:${(a.convocatoria as { uid: string }).uid}`)).toEqual([
      'editada:a',
      'cancelada:b',
      'nueva:c',
    ]);
  });

  it('sin cambios, cambios del propio usuario o una cerrada no avisan', () => {
    const previas = huellasConvocatorias([conv('a', 'publicada', 5)]);
    expect(avisosDeConvocatorias(previas, [conv('a', 'publicada', 5)], 'u-1')).toEqual([]);
    expect(avisosDeConvocatorias(previas, [conv('a', 'cancelada', 6, 'u-1')], 'u-1')).toEqual([]);
    expect(avisosDeConvocatorias(previas, [conv('a', 'cerrada', 6)], 'u-1')).toEqual([]);
  });
});

describe('lesiones sin revisar (escalado)', () => {
  it('cuenta las nuevas que no creó el propio usuario', () => {
    const actuales = [
      { uid: 'a', creado_por: 'u-x' },
      { uid: 'b', creado_por: 'u-1' },
      { uid: 'c', creado_por: 'u-y' },
    ];
    expect(incidenciasNuevas(new Set(['a']), actuales, 'u-1')).toBe(1);
    expect(incidenciasNuevas(new Set(), actuales, null)).toBe(3);
  });
});
