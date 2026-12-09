import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mockNavigation } from '../../../test/mocks/libraries';
import { asistencia, convDatos, resetConvocatorias } from '../../../test/utils/convocatoriasDatos';
import {
  clubFixture,
  datos,
  resetDatos,
  screenProps,
} from '../../../test/utils/coordinadorFixtures';
import { eventosDatos, HOY, resetEventos } from '../../../test/utils/eventosDatos';
import { makeMiembro, renderWithProviders } from '../../../test/utils/renderWithProviders';
import type { ConnectivityContextValue } from '../../contexts/ConnectivityContext';
import type { Rol } from '../../models';
import * as asistenciaService from '../../services/asistencia.service';
import * as convService from '../../services/convocatorias.service';
import * as eventosService from '../../services/eventos.service';
import * as shareService from '../../services/share.service';
import { PaseListaScreen } from '../asistencia/PaseListaScreen';
import { CalendarScreen } from '../calendario/CalendarScreen';
import { EventoDetalleScreen } from '../calendario/EventoDetalleScreen';
import { InicioEventos } from '../calendario/InicioEventos';
import { ConvocatoriaFormScreen } from './ConvocatoriaFormScreen';
import { ConvocatoriaPanelScreen } from './ConvocatoriaPanelScreen';
import {
  ConvocatoriasPendientes,
  ConvocatoriasRespuesta,
  MisConvocatoriasScreen,
} from './MisConvocatoriasScreen';
import { RespuestaCard } from './RespuestaCard';

vi.mock(
  '../../coordinator/useClubData',
  async () => (await import('../../../test/utils/coordinadorDatos')).useClubDataMock,
);
vi.mock(
  '../../services/eventos.service',
  async () => (await import('../../../test/utils/eventosDatos')).eventosServiceMock,
);
vi.mock(
  '../../services/convocatorias.service',
  async () => (await import('../../../test/utils/convocatoriasDatos')).convocatoriasServiceMock,
);
vi.mock(
  '../../services/asistencia.service',
  async () => (await import('../../../test/utils/convocatoriasDatos')).asistenciaServiceMock,
);
vi.mock('../../services/share.service', () => ({ compartirTexto: vi.fn(async () => true) }));

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const type = (id: string, value: string) => fireEvent.changeText(screen.getByTestId(id), value);
const temporadaActiva = () => datos.temporadas?.find((t) => t.es_activa) ?? null;

interface Como {
  persona: string;
  equipos?: string[];
  tutelados?: string[];
}

function renderComo(
  rol: Rol,
  ui: ReactElement,
  como: Como,
  connectivity?: Partial<ConnectivityContextValue>,
) {
  const equipos = como.equipos ?? [];
  return renderWithProviders(ui, {
    connectivity,
    club: {
      club: clubFixture,
      temporada: temporadaActiva(),
      miembro: makeMiembro({
        roles: [rol],
        persona_uid: como.persona,
        equipos_entrenador: rol === 'entrenador' ? equipos : [],
        equipos_ayudante: rol === 'ayudante' ? equipos : [],
        equipos_jugador: rol === 'jugador' ? equipos : [],
        equipos_familiar: rol === 'familiar' ? equipos : [],
        jugadores_tutelados: como.tutelados ?? [],
      }),
    },
    role: { roles: [rol], activeRole: rol, visibleTeams: equipos },
  });
}

const entrenador = (ui: ReactElement) =>
  renderComo('entrenador', ui, { persona: 'p-coach', equipos: ['eq-1'] });
const jugadora = (ui: ReactElement) =>
  renderComo('jugador', ui, { persona: 'p-ana', equipos: ['eq-1'] });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  resetDatos();
  resetEventos();
  resetConvocatorias();
  vi.clearAllMocks();
  datos.equipos = datos.equipos?.map((e) =>
    e.uid === 'eq-1' ? { ...e, jugadores_uids: ['p-ana', 'p-luis', 'p-marta'] } : e,
  );
  eventosDatos.partidos = eventosDatos.partidos.map((p) =>
    p.uid === 'p-1' ? { ...p, convocatoria_uid: 'partido_p-1' } : p,
  );
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Crear convocatoria (CU-02)', () => {
  it('indicadores por jugador: lesión, sanción y faltó al anterior', async () => {
    convDatos.salud = [
      {
        uid: 's1',
        jugador_uid: 'p-luis',
        equipo_uid: 'eq-1',
        tipo: 'lesion',
        gravedad: 'leve',
        fecha_inicio: new Date(2026, 2, 1),
        estado: 'activa',
        reportado_por: 'p-coach',
        revisada: true,
      } as never,
    ];
    convDatos.sanciones = [
      {
        uid: 'n1',
        jugador_uid: 'p-marta',
        equipo_uid: 'eq-1',
        motivo: 'roja',
        partidos_restantes: 2,
      } as never,
    ];
    convDatos.anterior = { respuestas: [], asistencias: [asistencia('p-ana', 'justificado')] };
    await entrenador(
      <ConvocatoriaFormScreen
        {...screenProps('ConvocatoriaForm', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('jugador-p-luis-lesion')).toHaveTextContent(/Lesión/);
    expect(await screen.findByTestId('jugador-p-marta-sancion')).toHaveTextContent(
      /Sanción: 2 partidos/,
    );
    expect(await screen.findByTestId('jugador-p-ana-anterior')).toHaveTextContent(
      /Faltó al anterior/,
    );
    expect(screen.getByTestId('jugador-p-ana')).toHaveProp(
      'accessibilityLabel',
      'Ana López, Dorsal 7 · Portero',
    );
    // BL-13: en un entrenamiento se propone sin el lesionado; la sanción solo cuenta en partidos.
    expect(screen.getByTestId('jugador-p-luis')).not.toBeChecked();
    expect(screen.getByTestId('jugador-p-marta')).toBeChecked();
    expect(screen.getByTestId('propuesta-sin-marcar')).toHaveTextContent(
      'Sin marcar por lesión o sanción: Luis Pérez. Márcalos si quieres convocarlos.',
    );
  });

  describe('propuesta por defecto (BL-13)', () => {
    const lesionYSancion = () => {
      convDatos.salud = [
        {
          uid: 's1',
          jugador_uid: 'p-luis',
          equipo_uid: 'eq-1',
          tipo: 'lesion',
          gravedad: 'leve',
          fecha_inicio: new Date(2026, 2, 1),
          estado: 'en_recuperacion',
          reportado_por: 'p-coach',
          revisada: true,
        } as never,
      ];
      convDatos.sanciones = [
        {
          uid: 'n1',
          jugador_uid: 'p-marta',
          equipo_uid: 'eq-1',
          motivo: 'roja',
          partidos_restantes: 1,
        } as never,
      ];
    };
    const partidoNuevo = () => {
      eventosDatos.partidos = eventosDatos.partidos.map((p) =>
        p.uid === 'p-1' ? { ...p, convocatoria_uid: undefined } : p,
      );
    };

    it('partido nuevo: sin el lesionado ni la sancionada; se pueden volver a marcar', async () => {
      lesionYSancion();
      partidoNuevo();
      eventosDatos.agenda = [];
      await entrenador(
        <ConvocatoriaFormScreen
          {...screenProps('ConvocatoriaForm', { tipo: 'partido', eventoUid: 'p-1' })}
        />,
      );
      expect(await screen.findByTestId('num-convocados')).toHaveTextContent('1 convocado');
      expect(screen.getByTestId('jugador-p-ana')).toBeChecked();
      expect(screen.getByTestId('jugador-p-luis')).not.toBeChecked();
      expect(screen.getByTestId('jugador-p-marta')).not.toBeChecked();
      expect(screen.getByTestId('propuesta-sin-marcar')).toHaveTextContent(
        /^Sin marcar por lesión o sanción: Luis Pérez, Marta Gil\./,
      );
      await press('jugador-p-marta');
      expect(screen.getByTestId('propuesta-sin-marcar')).toHaveTextContent(
        /^Sin marcar por lesión o sanción: Luis Pérez\./,
      );
      await press('btn-marcar-todos');
      expect(screen.queryByTestId('propuesta-sin-marcar')).toBeNull();
      expect(screen.getByTestId('num-convocados')).toHaveTextContent('3 convocados');
      // Marcados a mano, al publicar se avisa como siempre.
      await press('btn-publicar-convocatoria');
      await press('modal-pocos-jugadores-confirm');
      const conflictos = await screen.findByTestId('modal-conflictos');
      expect(within(conflictos).getByText(/Luis Pérez/)).toBeOnTheScreen();
    });

    it('publica lo propuesto sin avisos de lesión ni sanción', async () => {
      lesionYSancion();
      partidoNuevo();
      eventosDatos.agenda = [];
      await entrenador(
        <ConvocatoriaFormScreen
          {...screenProps('ConvocatoriaForm', { tipo: 'partido', eventoUid: 'p-1' })}
        />,
      );
      await screen.findByTestId('num-convocados');
      await press('btn-publicar-convocatoria');
      await press('modal-pocos-jugadores-confirm');
      await waitFor(() => expect(convService.guardarConvocatoria).toHaveBeenCalled());
      expect(screen.queryByTestId('modal-conflictos')).toBeNull();
      expect(vi.mocked(convService.guardarConvocatoria).mock.calls[0]?.[2]).toMatchObject({
        jugadores_uids: ['p-ana'],
      });
    });

    it('espera a las lesiones y sanciones; si no se pueden leer, toda la plantilla', async () => {
      lesionYSancion();
      partidoNuevo();
      let fallar: (e: Error) => void = () => undefined;
      vi.mocked(convService.cargarContextoEquipo).mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            fallar = reject;
          }),
      );
      await entrenador(
        <ConvocatoriaFormScreen
          {...screenProps('ConvocatoriaForm', { tipo: 'partido', eventoUid: 'p-1' })}
        />,
      );
      await waitFor(() => expect(convService.cargarContextoEquipo).toHaveBeenCalled());
      // Mientras llegan, no se propone nada (no hay lista que marcar).
      expect(screen.queryByTestId('num-convocados')).toBeNull();
      await act(async () => {
        fallar(Object.assign(new Error('permiso'), { code: 'permission-denied' }));
      });
      expect(await screen.findByTestId('num-convocados')).toHaveTextContent('3 convocados');
      expect(screen.queryByTestId('propuesta-sin-marcar')).toBeNull();
    });

    it('una convocatoria ya guardada conserva su selección', async () => {
      lesionYSancion();
      await entrenador(
        <ConvocatoriaFormScreen
          {...screenProps('ConvocatoriaForm', { tipo: 'partido', eventoUid: 'p-1' })}
        />,
      );
      expect(await screen.findByTestId('externo-p-otro')).toBeOnTheScreen();
      // La guardada tiene a Ana y a Luis (lesionado): se respeta.
      expect(screen.getByTestId('jugador-p-luis')).toBeChecked();
      expect(screen.queryByTestId('propuesta-sin-marcar')).toBeNull();
    });
  });

  it('publicar: aviso de pocos jugadores, conflicto de un externo y «Guardar de todos modos»', async () => {
    const { contexts } = await entrenador(
      <ConvocatoriaFormScreen
        {...screenProps('ConvocatoriaForm', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    // Por defecto, toda la plantilla.
    expect(await screen.findByTestId('num-convocados')).toHaveTextContent('3 convocados');
    await press('jugador-p-luis');
    expect(screen.getByTestId('jugador-p-luis')).not.toBeChecked();
    await press('btn-anadir-externos');
    await press('modal-externos-item-p-otro');
    expect(screen.getByTestId('externo-p-otro')).toBeOnTheScreen();
    await press('btn-publicar-convocatoria');
    const pocos = screen.getByTestId('modal-pocos-jugadores');
    expect(
      within(pocos).getByText(/Has convocado a 3 y la modalidad necesita 11/),
    ).toBeOnTheScreen();
    await press('modal-pocos-jugadores-confirm');
    const conflictos = await screen.findByTestId('modal-conflictos');
    expect(within(conflictos).getByText('1 jugador convocado a la vez')).toBeOnTheScreen();
    expect(eventosService.cargarAgenda).toHaveBeenCalled();
    await press('modal-conflictos-confirm');
    await waitFor(() => expect(convService.guardarConvocatoria).toHaveBeenCalled());
    expect(convService.guardarConvocatoria).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      {
        evento_tipo: 'entrenamiento',
        evento_uid: 'e-1',
        titulo: 'Táctica',
        mensaje: undefined,
        jugadores_uids: ['p-ana', 'p-marta'],
        jugadores_externos_uids: ['p-otro'],
        cierre_respuestas_en: new Date(2026, 2, 10, 18),
      },
      { publicar: true },
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'convocatorias.mensajes.publicada',
      params: { count: 3 },
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('un externo lesionado (resumen de disponibilidad): se ve al elegirlo, al convocarlo y al publicar (BL-14)', async () => {
    convDatos.lesionados = ['p-otro'];
    // Partido sin convocatoria todavía.
    eventosDatos.partidos = eventosDatos.partidos.map((p) =>
      p.uid === 'p-1' ? { ...p, convocatoria_uid: undefined } : p,
    );
    eventosDatos.agenda = [];
    await entrenador(
      <ConvocatoriaFormScreen
        {...screenProps('ConvocatoriaForm', { tipo: 'partido', eventoUid: 'p-1' })}
      />,
    );
    await screen.findByTestId('num-convocados');
    await press('btn-anadir-externos');
    expect(screen.getByTestId('modal-externos-item-p-otro')).toHaveTextContent(
      /Alevín A · ● Lesión/,
    );
    await press('modal-externos-item-p-otro');
    expect(within(screen.getByTestId('externo-p-otro')).getByText('● Lesión')).toBeOnTheScreen();
    await press('btn-publicar-convocatoria');
    await press('modal-pocos-jugadores-confirm');
    const conflictos = await screen.findByTestId('modal-conflictos');
    expect(within(conflictos).getByText('Con lesión activa: Otro Equipo')).toBeOnTheScreen();
    expect(convService.guardarConvocatoria).not.toHaveBeenCalled();
  });

  it('valida jugadores y guarda un borrador sin publicar', async () => {
    const { contexts } = await entrenador(
      <ConvocatoriaFormScreen
        {...screenProps('ConvocatoriaForm', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    await screen.findByTestId('num-convocados');
    await press('btn-desmarcar-todos');
    await press('btn-publicar-convocatoria');
    expect(screen.getByTestId('jugadores-error')).toHaveTextContent(
      'Convoca al menos a un jugador.',
    );
    expect(convService.guardarConvocatoria).not.toHaveBeenCalled();
    await press('btn-marcar-todos');
    await type('input-mensaje-convocatoria', 'Traed agua');
    await press('btn-borrador-convocatoria');
    await waitFor(() => expect(convService.guardarConvocatoria).toHaveBeenCalled());
    expect(vi.mocked(convService.guardarConvocatoria).mock.calls[0]?.[3]).toEqual({
      publicar: false,
    });
    expect(vi.mocked(convService.guardarConvocatoria).mock.calls[0]?.[2]).toMatchObject({
      mensaje: 'Traed agua',
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'convocatorias.mensajes.borrador',
    });
  });

  it('editar una publicada: «Guardar cambios» sin conflictos', async () => {
    eventosDatos.agenda = [];
    const { contexts } = await entrenador(
      <ConvocatoriaFormScreen
        {...screenProps('ConvocatoriaForm', { tipo: 'partido', eventoUid: 'p-1' })}
      />,
    );
    expect(await screen.findByTestId('externo-p-otro')).toBeOnTheScreen();
    expect(screen.getByTestId('jugador-p-marta')).not.toBeChecked();
    expect(screen.getByTestId('input-mensaje-convocatoria')).toHaveProp(
      'value',
      'Llevad las dos equipaciones',
    );
    await press('btn-guardar-convocatoria');
    await press('modal-pocos-jugadores-confirm');
    await waitFor(() => expect(convService.guardarConvocatoria).toHaveBeenCalled());
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'convocatorias.mensajes.actualizada',
    });
  });

  it('sin permiso o con el evento cancelado no se convoca', async () => {
    await jugadora(
      <ConvocatoriaFormScreen
        {...screenProps('ConvocatoriaForm', { tipo: 'partido', eventoUid: 'p-1' })}
      />,
    );
    expect(await screen.findByTestId('convocatoria-bloqueada')).toHaveTextContent(
      /Solo el entrenador/,
    );
  });

  it('evento cancelado', async () => {
    await entrenador(
      <ConvocatoriaFormScreen
        {...screenProps('ConvocatoriaForm', { tipo: 'entrenamiento', eventoUid: 'e-cancel' })}
      />,
    );
    expect(await screen.findByTestId('convocatoria-bloqueada')).toHaveTextContent(
      /Solo se convocan eventos programados/,
    );
  });
});

describe('Panel de respuestas (§8.4)', () => {
  it('confirmados, rechazados con motivo, pendientes y porcentaje', async () => {
    await entrenador(
      <ConvocatoriaPanelScreen
        {...screenProps('ConvocatoriaPanel', { tipo: 'partido', eventoUid: 'p-1' })}
      />,
    );
    expect(await screen.findByTestId('confirmado-p-luis')).toHaveTextContent(/Luis Pérez/);
    expect(screen.getByTestId('rechazado-p-otro')).toHaveTextContent(/Otro Equipo · Lesión/);
    expect(screen.getByText('Tobillo')).toBeOnTheScreen();
    expect(screen.getByTestId('pendiente-p-ana')).toHaveTextContent(/Ana López/);
    expect(screen.getByTestId('panel-porcentaje')).toHaveTextContent(/67/);
    expect(screen.getByTestId('panel-estado')).toHaveTextContent(/Publicada/);
  });

  it('recordar a pendientes envía el push o comparte el aviso; cerrar y cancelar piden confirmación', async () => {
    const { contexts } = await entrenador(
      <ConvocatoriaPanelScreen
        {...screenProps('ConvocatoriaPanel', { tipo: 'partido', eventoUid: 'p-1' })}
      />,
    );
    await screen.findByTestId('pendiente-p-ana');
    await press('btn-recordar');
    await waitFor(() =>
      expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
        kind: 'success',
        messageKey: 'convocatorias.panel.recordatorioEnviado',
        params: { count: 1, total: 1 },
      }),
    );
    expect(convService.recordarPendientes).toHaveBeenCalledWith('club-a', 'partido_p-1');
    // Parcial y sin nadie con la app: avisa de compartir.
    vi.mocked(convService.recordarPendientes).mockResolvedValueOnce({
      pendientes: 3,
      notificados: 1,
    });
    await press('btn-recordar');
    await waitFor(() =>
      expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
        kind: 'warning',
        messageKey: 'convocatorias.panel.recordatorioParcial',
        params: { count: 1, total: 3 },
      }),
    );
    vi.mocked(convService.recordarPendientes).mockResolvedValueOnce({
      pendientes: 2,
      notificados: 0,
    });
    await press('btn-recordar');
    await waitFor(() =>
      expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
        kind: 'warning',
        messageKey: 'convocatorias.panel.recordatorioSinApp',
      }),
    );
    await press('btn-compartir-recordatorio');
    expect(shareService.compartirTexto).toHaveBeenCalledWith(
      expect.stringContaining('Pendientes: Ana López.'),
    );
    await press('btn-cerrar-respuestas');
    await press('modal-confirmar-panel-confirm');
    await waitFor(() =>
      expect(convService.cerrarConvocatoria).toHaveBeenCalledWith('club-a', 'u-1', 'partido_p-1'),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'convocatorias.mensajes.cerrada',
    });
    await press('btn-cancelar-convocatoria');
    await press('modal-confirmar-panel-confirm');
    await waitFor(() => expect(convService.cancelarConvocatoria).toHaveBeenCalled());
    await press('btn-editar-convocatoria');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('ConvocatoriaForm', {
      tipo: 'partido',
      eventoUid: 'p-1',
    });
  });

  it('jugadores a los que no se pudo notificar y cierre ya pasado', async () => {
    const conv = convDatos.convocatorias['partido_p-1'];
    if (conv) {
      convDatos.convocatorias['partido_p-1'] = {
        ...conv,
        notificacion_fallida_uids: ['p-ana'],
        cierre_respuestas_en: new Date(2026, 2, 9),
      };
    }
    await entrenador(
      <ConvocatoriaPanelScreen
        {...screenProps('ConvocatoriaPanel', { tipo: 'partido', eventoUid: 'p-1' })}
      />,
    );
    expect(await screen.findByTestId('panel-notificacion-fallida')).toBeOnTheScreen();
    expect(screen.getByTestId('panel-cerrada')).toBeOnTheScreen();
    expect(screen.getByTestId('pendiente-p-ana')).toHaveTextContent(/Sin respuesta/);
    expect(screen.queryByTestId('btn-recordar')).toBeNull();
  });
});

/** Sin conexión (§13): la operación queda en la cola y se ve como pendiente. */
const sinConexion = (pendiente: Record<string, unknown> | null = null) => ({
  online: false,
  ejecutar: vi.fn(async () => ({ estado: 'pendiente' as const })),
  pendienteDe: vi.fn((clave: string) =>
    pendiente && pendiente.clave === clave ? (pendiente as never) : null,
  ),
});

describe('Sin conexión (§13)', () => {
  it('la respuesta se guarda en la cola con su aviso, sin escribir en Firestore', async () => {
    const conexion = sinConexion();
    const { contexts } = await renderComo(
      'jugador',
      <RespuestaCard convId="partido_p-1" jugadorUid="p-ana" />,
      { persona: 'p-ana', equipos: ['eq-1'] },
      conexion,
    );
    await screen.findByTestId('respuesta-p-ana-confirmar');
    await press('respuesta-p-ana-confirmar');
    await waitFor(() => expect(conexion.ejecutar).toHaveBeenCalled());
    expect(conexion.ejecutar).toHaveBeenCalledWith(
      {
        tipo: 'respuesta_convocatoria',
        datos: {
          convId: 'partido_p-1',
          jugadorUid: 'p-ana',
          respondidoPor: 'p-ana',
          respuesta: { estado: 'confirmada' },
          equipoSalud: null,
        },
      },
      { clubId: 'club-a', actorUid: 'u-1' },
    );
    expect(convService.responderConvocatoria).not.toHaveBeenCalled();
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'info',
      messageKey: 'offline.guardadoSinConexion',
    });
  });

  it('una respuesta en la cola se ve con «Pendiente de sincronización»', async () => {
    await renderComo(
      'jugador',
      <RespuestaCard convId="partido_p-1" jugadorUid="p-ana" />,
      { persona: 'p-ana', equipos: ['eq-1'] },
      sinConexion({
        clave: 'respuesta_convocatoria:partido_p-1:p-ana',
        tipo: 'respuesta_convocatoria',
        datos: { respuesta: { estado: 'rechazada' } },
      }),
    );
    expect(await screen.findByTestId('respuesta-p-ana-pendiente')).toHaveTextContent(
      'Pendiente de sincronización',
    );
    expect(screen.getByTestId('respuesta-p-ana-estado')).toHaveTextContent(/No va/);
  });

  it('pase de lista: se guarda en la cola y, al volver, se ve lo pendiente', async () => {
    const conexion = sinConexion();
    const { contexts } = await renderComo(
      'entrenador',
      <PaseListaScreen
        {...screenProps('PaseLista', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
      { persona: 'p-coach', equipos: ['eq-1'] },
      conexion,
    );
    await screen.findByTestId('pase-lista-filas');
    await press('fila-p-luis-alternar');
    await press('btn-guardar-asistencia');
    await waitFor(() => expect(conexion.ejecutar).toHaveBeenCalled());
    expect(vi.mocked(conexion.ejecutar).mock.calls[0]).toEqual([
      {
        tipo: 'asistencia',
        datos: expect.objectContaining({
          actorPersonaUid: 'p-coach',
          tipo: 'entrenamiento',
          eventoUid: 'e-1',
          filas: expect.arrayContaining([{ jugador_uid: 'p-luis', estado: 'ausente' }]),
        }),
      },
      { clubId: 'club-a', actorUid: 'u-1' },
    ]);
    expect(asistenciaService.guardarAsistencia).not.toHaveBeenCalled();
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'info',
      messageKey: 'offline.guardadoSinConexion',
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('pase de lista pendiente: marcador y la lista que se guardó', async () => {
    await renderComo(
      'entrenador',
      <PaseListaScreen
        {...screenProps('PaseLista', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
      { persona: 'p-coach', equipos: ['eq-1'] },
      sinConexion({
        clave: 'asistencia:entrenamiento:e-1',
        tipo: 'asistencia',
        datos: { filas: [{ jugador_uid: 'p-marta', estado: 'ausente', motivo: 'estudios' }] },
      }),
    );
    expect(await screen.findByTestId('pase-lista-pendiente')).toBeOnTheScreen();
    expect(screen.getByTestId('fila-p-marta-ausente')).toBeChecked();
  });
});

describe('Confirmar asistencia (CU-03)', () => {
  it('«Confirmar» en un toque con aviso «Asistencia confirmada»', async () => {
    const { contexts } = await jugadora(<RespuestaCard convId="partido_p-1" jugadorUid="p-ana" />);
    expect(await screen.findByTestId('respuesta-p-ana-estado')).toHaveTextContent(
      /Pendiente de respuesta/,
    );
    expect(screen.getByTestId('respuesta-p-ana-mensaje')).toHaveTextContent(
      'Llevad las dos equipaciones',
    );
    await press('respuesta-p-ana-confirmar');
    await waitFor(() => expect(convService.responderConvocatoria).toHaveBeenCalled());
    expect(convService.responderConvocatoria).toHaveBeenCalledWith('club-a', {
      actorUid: 'u-1',
      convId: 'partido_p-1',
      jugadorUid: 'p-ana',
      respondidoPor: 'p-ana',
      respuesta: { estado: 'confirmada' },
      equipoSalud: null,
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'convocatorias.respuesta.confirmada',
    });
  });

  it('«No puedo» con motivo (lesión avisa al staff) y comentario', async () => {
    await jugadora(<RespuestaCard convId="partido_p-1" jugadorUid="p-ana" />);
    await screen.findByTestId('respuesta-p-ana-no-puedo');
    await press('respuesta-p-ana-no-puedo');
    await press('respuesta-p-ana-motivo-lesion');
    expect(screen.getByText('Avisaremos al cuerpo técnico de la lesión.')).toBeOnTheScreen();
    await type('respuesta-p-ana-comentario', 'Tobillo');
    await press('respuesta-p-ana-modal-confirm');
    await waitFor(() => expect(convService.responderConvocatoria).toHaveBeenCalled());
    expect(vi.mocked(convService.responderConvocatoria).mock.calls[0]?.[1].respuesta).toEqual({
      estado: 'rechazada',
      motivo: 'lesion',
      comentario: 'Tobillo',
    });
  });

  it('ya respondida: «Ya respondiste el …» y «Cambiar respuesta»', async () => {
    await renderComo('jugador', <RespuestaCard convId="partido_p-1" jugadorUid="p-luis" />, {
      persona: 'p-luis',
      equipos: ['eq-1'],
    });
    expect(await screen.findByTestId('respuesta-p-luis-respondida')).toHaveTextContent(
      /Ya respondiste el/,
    );
    expect(screen.queryByTestId('respuesta-p-luis-confirmar')).toBeNull();
    await press('respuesta-p-luis-cambiar');
    expect(screen.getByTestId('respuesta-p-luis-confirmar')).toBeOnTheScreen();
  });

  it('el familiar responde por su tutelado; tras el cierre no hay botones', async () => {
    await renderComo('familiar', <RespuestaCard convId="partido_p-1" jugadorUid="p-ana" />, {
      persona: 'p-fam',
      equipos: ['eq-1'],
      tutelados: ['p-ana'],
    });
    expect(await screen.findByText('Ana López')).toBeOnTheScreen();
    await press('respuesta-p-ana-confirmar');
    await waitFor(() =>
      expect(vi.mocked(convService.responderConvocatoria).mock.calls[0]?.[1]).toMatchObject({
        jugadorUid: 'p-ana',
        respondidoPor: 'p-fam',
      }),
    );
  });

  it('cerrada o sin convocar: sin botones', async () => {
    const conv = convDatos.convocatorias['partido_p-1'];
    if (conv)
      convDatos.convocatorias['partido_p-1'] = {
        ...conv,
        cierre_respuestas_en: new Date(2026, 2, 9),
      };
    await jugadora(
      <>
        <RespuestaCard convId="partido_p-1" jugadorUid="p-ana" />
        <RespuestaCard convId="partido_p-1" jugadorUid="p-marta" />
      </>,
    );
    expect(await screen.findByTestId('respuesta-p-ana-cerrada')).toBeOnTheScreen();
    expect(screen.queryByTestId('respuesta-p-ana-confirmar')).toBeNull();
    expect(screen.queryByTestId('respuesta-p-marta')).toBeNull();
  });
});

describe('Mis convocatorias e Inicio', () => {
  it('jugador: sus convocatorias con la respuesta; abrir lleva al detalle', async () => {
    await jugadora(<MisConvocatoriasScreen />);
    expect(await screen.findByTestId('mi-convocatoria-partido_p-1')).toBeOnTheScreen();
    expect(await screen.findByTestId('respuesta-p-ana-confirmar')).toBeOnTheScreen();
    await press('abrir-partido_p-1');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EventoDetalle', {
      tipo: 'partido',
      uid: 'p-1',
    });
  });

  it('familiar sin convocatorias', async () => {
    await renderComo('familiar', <MisConvocatoriasScreen />, {
      persona: 'p-fam',
      tutelados: ['p-marta'],
    });
    expect(screen.getByText('Convocatorias de tus jugadores')).toBeOnTheScreen();
    expect(await screen.findByTestId('mis-convocatorias-vacio')).toBeOnTheScreen();
  });

  it('Inicio del jugador: convocatorias abiertas con respuesta rápida (≤ 3 pasos)', async () => {
    await jugadora(<ConvocatoriasPendientes />);
    expect(await screen.findByTestId('respuesta-p-ana-confirmar')).toBeOnTheScreen();
    await press('pendiente-abrir-partido_p-1');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('calendario', {
      screen: 'EventoDetalle',
      params: { tipo: 'partido', uid: 'p-1' },
    });
  });

  it('Inicio del entrenador: % de respuesta de cada convocatoria', async () => {
    await entrenador(<ConvocatoriasRespuesta />);
    expect(await screen.findByTestId('resumen-partido_p-1-valor')).toHaveTextContent(
      /2 de 3 respuestas \(67/,
    );
    await press('resumen-partido_p-1');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('calendario', {
      screen: 'ConvocatoriaPanel',
      params: { tipo: 'partido', eventoUid: 'p-1' },
    });
  });

  it('Inicio del ayudante: «Pasar lista» en los eventos de hoy', async () => {
    await renderComo('ayudante', <InicioEventos modo="hoy" />, {
      persona: 'p-asist',
      equipos: ['eq-2'],
    });
    await screen.findByTestId('btn-inicio-pase-e-2');
    await press('btn-inicio-pase-e-2');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('calendario', {
      screen: 'PaseLista',
      params: { tipo: 'entrenamiento', eventoUid: 'e-2' },
    });
  });

  it('Inicio del jugador: el próximo evento con su convocatoria', async () => {
    eventosDatos.partidos = eventosDatos.partidos.filter((p) => p.uid !== 'p-vivo');
    eventosDatos.entrenamientos = [];
    await jugadora(<InicioEventos modo="siguiente" />);
    expect(await screen.findByTestId('inicio-evento-p-1')).toBeOnTheScreen();
    expect(await screen.findByTestId('respuesta-p-ana-confirmar')).toBeOnTheScreen();
  });

  it('calendario del jugador: su respuesta en la tarjeta del evento', async () => {
    await jugadora(<CalendarScreen />);
    await screen.findByTestId('lista-eventos-dia');
    await press('dia-2026-03-14');
    expect(await screen.findByTestId('chip-respuesta-partido_p-1-p-ana')).toHaveTextContent(
      /Pendiente de respuesta/,
    );
  });
});

describe('Detalle del evento: convocatoria y asistencia', () => {
  it('staff: resumen, ver respuestas y validar asistencia del partido', async () => {
    await entrenador(
      <EventoDetalleScreen {...screenProps('EventoDetalle', { tipo: 'partido', uid: 'p-1' })} />,
    );
    // La convocatoria y sus respuestas llegan por separado: se espera al resumen completo.
    await waitFor(() =>
      expect(screen.getByTestId('convocatoria-resumen')).toHaveTextContent(/2 de 3 han respondido/),
    );
    await press('btn-ver-respuestas');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('ConvocatoriaPanel', {
      tipo: 'partido',
      eventoUid: 'p-1',
    });
    expect(await screen.findByTestId('asistencia-pendiente')).toBeOnTheScreen();
    await press('btn-pasar-lista');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('PaseLista', {
      tipo: 'partido',
      eventoUid: 'p-1',
    });
  });

  it('sin convocatoria: «Crear convocatoria»; pase de lista registrado', async () => {
    eventosDatos.entrenamientos = eventosDatos.entrenamientos.map((e) =>
      e.uid === 'e-1'
        ? {
            ...e,
            asistencia_registrada_en: new Date(2026, 2, 10, 19, 45),
            asistencia_registrada_por: 'p-coach',
          }
        : e,
    );
    await entrenador(
      <EventoDetalleScreen
        {...screenProps('EventoDetalle', { tipo: 'entrenamiento', uid: 'e-1' })}
      />,
    );
    await screen.findByTestId('btn-crear-convocatoria');
    await press('btn-crear-convocatoria');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('ConvocatoriaForm', {
      tipo: 'entrenamiento',
      eventoUid: 'e-1',
    });
    expect(screen.getByTestId('asistencia-registrada')).toHaveTextContent(/por Eva Entrena/);
    expect(screen.getByTestId('btn-pasar-lista')).toHaveTextContent(/Editar el registro/);
  });

  it('jugador: su respuesta y su asistencia registrada', async () => {
    convDatos.asistencias['p-1'] = [asistencia('p-ana', 'ausente', { motivo: 'enfermedad' })];
    await jugadora(
      <EventoDetalleScreen {...screenProps('EventoDetalle', { tipo: 'partido', uid: 'p-1' })} />,
    );
    expect(await screen.findByTestId('respuesta-p-ana-confirmar')).toBeOnTheScreen();
    expect(await screen.findByTestId('asistencia-propia-p-ana')).toHaveTextContent(
      'Asistencia de Ana López: Ausente · Enfermedad',
    );
    expect(screen.queryByTestId('btn-pasar-lista')).toBeNull();
  });
});

describe('Pasar lista (CU-04) y validar asistencia', () => {
  it('partido: orden por respuesta, valores por defecto y guardado con resumen', async () => {
    const { contexts } = await entrenador(
      <PaseListaScreen {...screenProps('PaseLista', { tipo: 'partido', eventoUid: 'p-1' })} />,
    );
    // El orden depende de las respuestas, que llegan después que la plantilla.
    await waitFor(() => {
      const orden = within(screen.getByTestId('pase-lista-filas'))
        .getAllByTestId(/^fila-p-[a-z]+$/)
        .map((n) => String(n.props.testID));
      expect(orden).toEqual(['fila-p-luis', 'fila-p-ana', 'fila-p-otro']);
    });
    expect(screen.getByTestId('fila-p-otro-ausente')).toBeChecked();
    expect(screen.getByTestId('pase-lista-resumen')).toHaveTextContent(
      '2 presentes, 1 ausente (1 por lesión), 0 justificados',
    );
    // Tocar alterna presente ↔ ausente; Justificado pide el motivo.
    await press('fila-p-luis-alternar');
    expect(screen.getByTestId('fila-p-luis-ausente')).toBeChecked();
    await press('fila-p-ana-justificado');
    await press('lista-motivos-estudios');
    expect(screen.getByTestId('fila-p-ana-justificado')).toBeChecked();
    await press('btn-guardar-asistencia');
    await waitFor(() => expect(asistenciaService.guardarAsistencia).toHaveBeenCalled());
    expect(vi.mocked(asistenciaService.guardarAsistencia).mock.calls[0]?.[1]).toMatchObject({
      actorUid: 'u-1',
      actorPersonaUid: 'p-coach',
      tipo: 'partido',
      eventoUid: 'p-1',
      filas: [
        { jugador_uid: 'p-luis', estado: 'ausente' },
        { jugador_uid: 'p-ana', estado: 'justificado', motivo: 'estudios' },
        { jugador_uid: 'p-otro', estado: 'ausente', motivo: 'lesion' },
      ],
    });
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'asistencia.guardada',
      params: { resumen: '0 presentes, 2 ausentes (1 por lesión), 1 justificado' },
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('entrenamiento sin nadie presente: «¿El entrenamiento fue cancelado?» y cancelación', async () => {
    await entrenador(
      <PaseListaScreen
        {...screenProps('PaseLista', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    await screen.findByTestId('pase-lista-filas');
    for (const uid of ['p-ana', 'p-luis', 'p-marta']) await press(`fila-${uid}-alternar`);
    await press('btn-guardar-asistencia');
    expect(screen.getByTestId('modal-nadie-presente')).toBeOnTheScreen();
    expect(asistenciaService.guardarAsistencia).not.toHaveBeenCalled();
    await press('modal-nadie-presente-confirm');
    await type('input-motivo-cancelacion', 'Tormenta');
    await press('modal-cancelar-evento-confirm');
    await waitFor(() =>
      expect(eventosService.cancelarEvento).toHaveBeenCalledWith(
        'club-a',
        'u-1',
        'entrenamiento',
        'e-1',
        'Tormenta',
        'Infantil A · Táctica',
      ),
    );
  });

  it('registro existente: se carga para editar; modo uno a uno con gestos', async () => {
    eventosDatos.entrenamientos = eventosDatos.entrenamientos.map((e) =>
      e.uid === 'e-1'
        ? {
            ...e,
            asistencia_registrada_en: new Date(2026, 2, 10, 19, 45),
            asistencia_registrada_por: 'p-coach',
          }
        : e,
    );
    convDatos.asistencias['e-1'] = [asistencia('p-marta', 'justificado', { motivo: 'permiso' })];
    await entrenador(
      <PaseListaScreen
        {...screenProps('PaseLista', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('pase-lista-registrado')).toHaveTextContent(/por Eva Entrena/);
    expect(screen.getByTestId('fila-p-marta-justificado')).toBeChecked();
    await press('pase-lista-modo-uno');
    expect(screen.getByTestId('pase-lista-posicion')).toHaveTextContent('1 de 3');
    await press('btn-siguiente');
    expect(screen.getByTestId('pase-lista-posicion')).toHaveTextContent('2 de 3');
    const tarjeta = screen.getByTestId('pase-lista-uno');
    await fireEvent(tarjeta, 'touchStart', { nativeEvent: { pageX: 300 } });
    await fireEvent(tarjeta, 'touchEnd', { nativeEvent: { pageX: 100 } });
    expect(screen.getByTestId('pase-lista-posicion')).toHaveTextContent('3 de 3');
    await fireEvent(tarjeta, 'touchStart', { nativeEvent: { pageX: 100 } });
    await fireEvent(tarjeta, 'touchEnd', { nativeEvent: { pageX: 300 } });
    expect(screen.getByTestId('pase-lista-posicion')).toHaveTextContent('2 de 3');
    await press('btn-anterior');
    expect(screen.getByTestId('pase-lista-jugador')).toHaveTextContent('Ana López');
  });

  it('el ayudante pasa lista de su equipo; un jugador no', async () => {
    await renderComo(
      'ayudante',
      <PaseListaScreen
        {...screenProps('PaseLista', { tipo: 'entrenamiento', eventoUid: 'e-2' })}
      />,
      {
        persona: 'p-asist',
        equipos: ['eq-2'],
      },
    );
    expect(await screen.findByTestId('fila-p-otro')).toBeOnTheScreen();
  });

  it('sin permiso o evento cancelado', async () => {
    await jugadora(
      <PaseListaScreen
        {...screenProps('PaseLista', { tipo: 'entrenamiento', eventoUid: 'e-1' })}
      />,
    );
    expect(await screen.findByTestId('pase-lista-bloqueado')).toHaveTextContent(/Solo el staff/);
  });

  it('evento cancelado', async () => {
    await entrenador(
      <PaseListaScreen
        {...screenProps('PaseLista', { tipo: 'entrenamiento', eventoUid: 'e-cancel' })}
      />,
    );
    expect(await screen.findByTestId('pase-lista-bloqueado')).toHaveTextContent(/evento cancelado/);
  });
});
