import { describe, expect, it } from 'vitest';

import { createMockBatch, SERVER_TIMESTAMP } from '../../test/mocks/firebase-firestore';
import { recomputeMembership, type RecomputeMembershipParams } from './membership.service';

const params = (o: Partial<RecomputeMembershipParams> = {}): RecomputeMembershipParams => ({
  clubId: 'club-a',
  persona: {
    uid: 'p-1',
    user_uid: 'u-1',
    roles: ['jugador'],
    estado: 'activo',
    bloqueado: false,
    tutelados_uids: [],
  },
  equiposTemporadaActiva: [
    {
      uid: 'eq-1',
      entrenadores_uids: [],
      ayudantes_uids: [],
      jugadores_uids: ['p-1'],
      es_activo: true,
    },
  ],
  miembroActual: null,
  actorUid: 'u-coord',
  ...o,
});

describe('recomputeMembership', () => {
  it('crea el miembro en el batch con auditoría completa', () => {
    const batch = createMockBatch();
    const result = recomputeMembership(batch, params());

    expect(result.status).toBe('creado');
    const [ref, data] = batch.set.mock.calls[0]!;
    expect((ref as { path: string }).path).toBe('clubs/club-a/miembros/u-1');
    expect(data).toMatchObject({
      persona_uid: 'p-1',
      roles: ['jugador'],
      estado: 'activo',
      equipos_jugador: ['eq-1'],
      creado_por: 'u-coord',
      creado_en: SERVER_TIMESTAMP,
      eliminado_en: null,
    });
  });

  it('actualiza solo si cambia algo', () => {
    const batch = createMockBatch();
    const primera = recomputeMembership(createMockBatch(), params());
    if (primera.status === 'sin-cuenta') throw new Error('inesperado');

    expect(recomputeMembership(batch, params({ miembroActual: primera.fields })).status).toBe(
      'sin-cambios',
    );
    expect(batch.update).not.toHaveBeenCalled();

    const cambio = recomputeMembership(
      batch,
      params({ miembroActual: primera.fields, equiposTemporadaActiva: [] }),
    );
    expect(cambio.status).toBe('actualizado');
    expect(batch.update.mock.calls[0]![1]).toMatchObject({
      equipos_jugador: [],
      actualizado_por: 'u-coord',
    });
  });

  it('una persona sin cuenta vinculada no tiene miembro que escribir', () => {
    const batch = createMockBatch();
    const p = params().persona;
    expect(recomputeMembership(batch, params({ persona: { ...p, user_uid: null } })).status).toBe(
      'sin-cuenta',
    );
    expect(batch.set).not.toHaveBeenCalled();
  });

  it('bloquear la persona bloquea el miembro', () => {
    const batch = createMockBatch();
    const p = params().persona;
    const result = recomputeMembership(batch, params({ persona: { ...p, bloqueado: true } }));
    expect(result.status === 'creado' && result.fields.estado).toBe('bloqueado');
  });
});
