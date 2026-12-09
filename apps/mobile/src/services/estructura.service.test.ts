import { addDoc, onSnapshot, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { MockRef } from '../../test/mocks/firebase-firestore';
import {
  nextBatch,
  nextTransaction,
  seeded,
  useStore,
  writesOf,
  type Store,
} from '../../test/utils/firestoreStore';
import {
  activarTemporada,
  actualizarTemporada,
  cerrarTemporada,
  copiarEstructura,
  crearTemporada,
  eliminarCategoria,
  eliminarDivision,
  eliminarRecurso,
  eliminarSistema,
  guardarCategoria,
  guardarDivision,
  guardarRecurso,
  guardarSistema,
  sembrarSistemasPredefinidos,
  subscribeCategorias,
  subscribeDivisiones,
  subscribeRecursos,
  subscribeSistemas,
  subscribeTemporadas,
} from './estructura.service';
import { MAX_ESCRITURAS_LOTE, recalcularMembresiasClub } from './membership.service';

const C = 'clubs/c';
const temporada = (activa: boolean, estado = 'abierta') => ({
  nombre: activa ? '2024/25' : '2025/26',
  slug: activa ? '2024-25' : '2025-26',
  fecha_inicio: new Date(2024, 6, 1),
  fecha_fin: new Date(2025, 5, 30),
  estado,
  es_activa: activa,
  ...seeded,
});
const equipo = (temporada_uid: string, extra: Record<string, unknown> = {}) => ({
  temporada_uid,
  categoria_uid: 'cat',
  nombre: 'Infantil A',
  entrenadores_uids: ['p-coach'],
  ayudantes_uids: [],
  jugadores_uids: ['p-1'],
  es_activo: true,
  ...seeded,
  ...extra,
});

let store: Store;
beforeEach(() => {
  store = {
    [`${C}/temporadas/2024-25`]: temporada(true),
    [`${C}/temporadas/2025-26`]: temporada(false),
    [`${C}/equipos/eq-old`]: equipo('2024-25', { division_uid: 'div-1', max_jugadores: 18 }),
    [`${C}/equipos/eq-new`]: equipo('2025-26', { jugadores_uids: ['p-2'], entrenadores_uids: [] }),
    [`${C}/divisiones/div-1`]: {
      temporada_uid: '2024-25',
      categoria_uid: 'cat',
      nombre: 'Preferente',
      nivel: 1,
      es_activa: true,
      ...seeded,
    },
    [`${C}/personas/p-1`]: {
      user_uid: 'u-1',
      nombre: 'Ana',
      apellidos: 'A',
      roles: ['jugador'],
      estado: 'activo',
      bloqueado: false,
      familiares_uids: [],
      tutelados_uids: [],
      equipo_uid: 'eq-old',
      ...seeded,
    },
    [`${C}/personas/p-2`]: {
      user_uid: null,
      nombre: 'Luis',
      apellidos: 'B',
      roles: ['jugador'],
      estado: 'activo',
      bloqueado: false,
      familiares_uids: [],
      tutelados_uids: [],
      ...seeded,
    },
    [`${C}/personas/p-coach`]: {
      user_uid: 'u-coach',
      nombre: 'Eva',
      apellidos: 'C',
      roles: ['entrenador'],
      estado: 'activo',
      bloqueado: false,
      familiares_uids: [],
      tutelados_uids: [],
      ...seeded,
    },
    [`${C}/miembros/u-1`]: {
      persona_uid: 'p-1',
      roles: ['jugador'],
      estado: 'activo',
      equipos_entrenador: [],
      equipos_ayudante: [],
      equipos_jugador: ['eq-old'],
      jugadores_tutelados: [],
      equipos_familiar: [],
      ...seeded,
    },
    [`${C}/miembros/u-coach`]: {
      persona_uid: 'p-coach',
      roles: ['entrenador'],
      estado: 'activo',
      equipos_entrenador: ['eq-old'],
      equipos_ayudante: [],
      equipos_jugador: [],
      jugadores_tutelados: [],
      equipos_familiar: [],
      ...seeded,
    },
  };
  useStore(store);
});

describe('temporadas', () => {
  it('crea con el slug como ID, abierta y no activa', async () => {
    const datos = {
      nombre: ' 2026/27 ',
      fecha_inicio: new Date(2026, 6, 1),
      fecha_fin: new Date(2027, 5, 30),
    };
    await expect(crearTemporada('c', datos, 'u-coord')).resolves.toBe('2026-27');
    const [ref, data] = vi.mocked(setDoc).mock.calls[0] as unknown as [
      MockRef,
      Record<string, unknown>,
    ];
    expect(ref.path).toBe(`${C}/temporadas/2026-27`);
    expect(data).toMatchObject({
      nombre: '2026/27',
      slug: '2026-27',
      estado: 'abierta',
      es_activa: false,
    });
  });

  it('edita y cierra', async () => {
    const datos = {
      nombre: '2025/26',
      fecha_inicio: new Date(2025, 7, 1),
      fecha_fin: new Date(2026, 5, 30),
    };
    await actualizarTemporada('c', '2025-26', datos, 'u-coord');
    await cerrarTemporada('c', '2025-26', 'u-coord');
    expect(
      vi.mocked(updateDoc).mock.calls.map((c) => [(c[0] as unknown as MockRef).path, c[1]]),
    ).toEqual([
      [`${C}/temporadas/2025-26`, expect.objectContaining({ nombre: '2025/26' })],
      [`${C}/temporadas/2025-26`, expect.objectContaining({ estado: 'cerrada' })],
    ]);
  });

  it('activar: transacción (una sola activa + club) y recálculo de membresías por lotes', async () => {
    const tx = nextTransaction(store);
    const batch = nextBatch();
    await activarTemporada('c', '2025-26', 'u-coord');
    const w = writesOf(tx);
    expect(w[`update:${C}/temporadas/2024-25`]).toMatchObject({ es_activa: false });
    expect(w[`update:${C}/temporadas/2025-26`]).toMatchObject({ es_activa: true });
    expect(w[`update:${C}`]).toMatchObject({ temporada_activa_uid: '2025-26' });
    expect(w[`set:${C}/auditoria`]).toMatchObject({ resumen: 'Temporada activa: 2025/26' });

    const b = writesOf(batch);
    expect(b[`update:${C}/personas/p-1`]).toMatchObject({ equipo_uid: null });
    expect(b[`update:${C}/personas/p-2`]).toMatchObject({ equipo_uid: 'eq-new' });
    expect(b[`update:${C}/miembros/u-1`]).toMatchObject({ equipos_jugador: [] });
    expect(b[`update:${C}/miembros/u-coach`]).toMatchObject({ equipos_entrenador: [] });
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });

  it('no activa una temporada cerrada', async () => {
    store[`${C}/temporadas/2025-26`] = temporada(false, 'cerrada');
    const tx = nextTransaction(store);
    await expect(activarTemporada('c', '2025-26', 'u-coord')).rejects.toMatchObject({
      messageKey: 'coordinador.temporadas.errors.cerrada',
    });
    expect(tx.update).not.toHaveBeenCalled();
  });

  it('el recálculo reparte las escrituras en lotes', async () => {
    for (let i = 0; i < MAX_ESCRITURAS_LOTE + 10; i++) {
      store[`${C}/personas/px-${i}`] = { ...store[`${C}/personas/p-2`], equipo_uid: 'otro' };
    }
    const b1 = nextBatch();
    const b2 = nextBatch();
    await expect(recalcularMembresiasClub('c', '2025-26', 'u-coord')).resolves.toBe(
      MAX_ESCRITURAS_LOTE + 14,
    );
    expect(b1.update).toHaveBeenCalledTimes(MAX_ESCRITURAS_LOTE);
    expect(b2.update).toHaveBeenCalledTimes(14);
  });

  it('copiar estructura: divisiones y equipos con IDs deterministas y staff', async () => {
    const batch = nextBatch();
    const resultado = await copiarEstructura({
      clubId: 'c',
      origen: { uid: '2024-25', nombre: '2024/25' },
      destino: { uid: '2025-26', nombre: '2025/26' },
      incluirStaff: true,
      esDestinoActiva: false,
      actorUid: 'u-coord',
    });
    expect(resultado).toEqual({ divisiones: 1, equipos: 1, omitidos: 0 });
    const w = writesOf(batch);
    expect(w[`set:${C}/divisiones/2025-26--div-1`]).toMatchObject({
      temporada_uid: '2025-26',
      nombre: 'Preferente',
    });
    expect(w[`set:${C}/equipos/2025-26--eq-old`]).toMatchObject({
      temporada_uid: '2025-26',
      division_uid: '2025-26--div-1',
      entrenadores_uids: ['p-coach'],
      jugadores_uids: [],
      max_jugadores: 18,
    });
    expect(w[`set:${C}/auditoria`]).toMatchObject({
      resumen: 'Copia de estructura 2024/25 → 2025/26: 1 equipos, 1 divisiones',
    });
  });

  it('copiar a la temporada activa recalcula las membresías; si ya está todo, no escribe', async () => {
    const copia = nextBatch();
    const recalculo = nextBatch();
    await copiarEstructura({
      clubId: 'c',
      origen: { uid: '2024-25', nombre: '2024/25' },
      destino: { uid: '2025-26', nombre: '2025/26' },
      incluirStaff: true,
      esDestinoActiva: true,
      actorUid: 'u-coord',
    });
    expect(copia.commit).toHaveBeenCalled();
    expect(recalculo.commit).toHaveBeenCalled();

    store[`${C}/divisiones/2025-26--div-1`] = {
      ...store[`${C}/divisiones/div-1`],
      temporada_uid: '2025-26',
    };
    store[`${C}/equipos/2025-26--eq-old`] = equipo('2025-26');
    const llamadas = vi.mocked(writeBatch).mock.calls.length;
    await expect(
      copiarEstructura({
        clubId: 'c',
        origen: { uid: '2024-25', nombre: '2024/25' },
        destino: { uid: '2025-26', nombre: '2025/26' },
        incluirStaff: true,
        esDestinoActiva: false,
        actorUid: 'u-coord',
      }),
    ).resolves.toEqual({ divisiones: 0, equipos: 0, omitidos: 2 });
    expect(writeBatch).toHaveBeenCalledTimes(llamadas);
  });
});

describe('categorías, divisiones, sistemas y recursos', () => {
  const categoria = {
    nombre: 'Infantil',
    edad_min: 12,
    edad_max: 13,
    genero: 'mixto' as const,
    modalidad: 'F11' as const,
    orden: 2,
  };

  it('crea y edita categorías; no borra una en uso', async () => {
    await guardarCategoria('c', null, categoria, 'u-coord');
    expect(addDoc).toHaveBeenCalled();
    await expect(guardarCategoria('c', 'cat', categoria, 'u-coord')).resolves.toBe('cat');
    await expect(eliminarCategoria('c', 'cat', 'u-coord')).rejects.toMatchObject({
      messageKey: 'coordinador.categorias.errors.enUso',
    });
    await eliminarCategoria('c', 'cat-libre', 'u-coord');
    const ultima = vi.mocked(updateDoc).mock.calls.at(-1) as unknown as [
      MockRef,
      Record<string, unknown>,
    ];
    expect(ultima[0].path).toBe(`${C}/categorias/cat-libre`);
    expect(ultima[1]).toMatchObject({ eliminado_por: 'u-coord' });
  });

  it('divisiones, sistemas y recursos: alta, edición y borrado lógico', async () => {
    const division = {
      temporada_uid: 't',
      categoria_uid: 'cat',
      nombre: 'Preferente',
      nivel: 1,
      es_activa: true,
    };
    await guardarDivision('c', null, division, 'u-coord');
    await guardarDivision('c', 'div-1', division, 'u-coord');
    await eliminarDivision('c', 'div-1', 'u-coord');
    const sistema = {
      nombre: '1-3-2-1',
      modalidad: 'F7' as const,
      num_jugadores: 7,
      posiciones: [],
      predefinido: false,
    };
    await guardarSistema('c', null, sistema, 'u-coord');
    await guardarSistema('c', 's-1', sistema, 'u-coord');
    await eliminarSistema('c', 's-1', 'u-coord');
    await guardarRecurso(
      'c',
      null,
      { tipo: 'campo', nombre: 'Campo 1', es_activo: true },
      'u-coord',
    );
    await guardarRecurso(
      'c',
      'r-1',
      { tipo: 'campo', nombre: 'Campo 1', es_activo: true },
      'u-coord',
    );
    await eliminarRecurso('c', 'r-1', 'u-coord');
    expect(vi.mocked(addDoc)).toHaveBeenCalledTimes(3);
    const rutas = vi.mocked(updateDoc).mock.calls.map((c) => (c[0] as unknown as MockRef).path);
    expect(rutas).toEqual([
      `${C}/divisiones/div-1`,
      `${C}/divisiones/div-1`,
      `${C}/sistemas_juego/s-1`,
      `${C}/sistemas_juego/s-1`,
      `${C}/recursos/r-1`,
      `${C}/recursos/r-1`,
    ]);
    // Vaciar los opcionales del recurso los borra (null).
    expect(vi.mocked(updateDoc).mock.calls[4]?.[1]).toMatchObject({ ubicacion: null, notas: null });
  });

  it('siembra solo las formaciones predefinidas que faltan (incluidas las borradas)', async () => {
    store[`${C}/sistemas_juego/predef-f11-1-4-4-2`] = {
      nombre: '1-4-4-2',
      ...seeded,
      eliminado_en: new Date(),
    };
    const batch = nextBatch();
    await expect(sembrarSistemasPredefinidos('c', 'u-coord')).resolves.toBe(8);
    expect(batch.set).toHaveBeenCalledTimes(8);
    expect(writesOf(batch)[`set:${C}/sistemas_juego/predef-f7-1-2-3-1`]).toMatchObject({
      predefinido: true,
    });

    for (const s of [
      'f11-1-4-3-3',
      'f11-1-4-2-3-1',
      'f11-1-3-5-2',
      'f11-1-3-4-3',
      'f8-1-3-3-1',
      'f8-1-2-3-2',
      'f7-1-3-2-1',
      'f7-1-2-3-1',
    ]) {
      store[`${C}/sistemas_juego/predef-${s}`] = { ...seeded };
    }
    await expect(sembrarSistemasPredefinidos('c', 'u-coord')).resolves.toBe(0);
  });

  it('suscripciones', () => {
    const onError = vi.fn();
    subscribeTemporadas('c', vi.fn(), onError);
    subscribeCategorias('c', vi.fn(), onError);
    subscribeDivisiones('c', 't', vi.fn(), onError);
    subscribeSistemas('c', vi.fn(), onError);
    subscribeRecursos('c', vi.fn(), onError);
    expect(onSnapshot).toHaveBeenCalledTimes(5);
  });
});
