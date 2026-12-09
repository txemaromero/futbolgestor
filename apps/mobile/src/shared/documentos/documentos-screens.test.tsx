import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mockNavigation } from '../../../test/mocks/libraries';
import {
  clubFixture,
  datos,
  resetDatos,
  screenProps,
} from '../../../test/utils/coordinadorFixtures';
import { docDatos, fotoElegida, resetDocumentos } from '../../../test/utils/documentosDatos';
import { HOY } from '../../../test/utils/eventosDatos';
import { makeMiembro, renderWithProviders } from '../../../test/utils/renderWithProviders';
import { AppError } from '../../domain/errors';
import { EquipoActivoProvider } from '../../entrenador/EquipoActivo';
import type { Rol } from '../../models';
import * as documentosService from '../../services/documentos.service';
import * as ficherosService from '../../services/ficheros.service';
import { DocumentoFormScreen, DocumentosEquipoScreen, DocumentosScreen } from './DocumentosScreens';

vi.mock(
  '../../coordinator/useClubData',
  async () => (await import('../../../test/utils/coordinadorDatos')).useClubDataMock,
);
vi.mock(
  '../../services/documentos.service',
  async () => (await import('../../../test/utils/documentosDatos')).documentosServiceMock,
);
vi.mock(
  '../../services/ficheros.service',
  async () => (await import('../../../test/utils/documentosDatos')).ficherosServiceMock,
);

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const type = (id: string, value: string) => fireEvent.changeText(screen.getByTestId(id), value);
const temporadaActiva = () => datos.temporadas?.find((t) => t.es_activa) ?? null;
const documentoDe = (uid: string) => docDatos.lista.find((d) => d.uid === uid);

interface Como {
  persona: string;
  equipos?: string[];
  tutelados?: string[];
}

function renderComo(rol: Rol, ui: ReactElement, como: Como) {
  const equipos = como.equipos ?? [];
  return renderWithProviders(<EquipoActivoProvider>{ui}</EquipoActivoProvider>, {
    club: {
      club: clubFixture,
      temporada: temporadaActiva(),
      miembro: makeMiembro({
        roles: [rol],
        persona_uid: como.persona,
        equipos_entrenador: rol === 'entrenador' ? equipos : [],
        equipos_jugador: rol === 'jugador' ? equipos : [],
        jugadores_tutelados: como.tutelados ?? [],
      }),
    },
    role: { roles: [rol], activeRole: rol, visibleTeams: rol === 'coordinador' ? 'all' : equipos },
  });
}

const lista = (params?: Record<string, unknown>) => (
  <DocumentosScreen {...screenProps('Documentos', params)} />
);
const form = (params: Record<string, unknown>) => (
  <DocumentoFormScreen {...screenProps('DocumentoForm', params)} />
);
const jugadora = (ui: ReactElement) =>
  renderComo('jugador', ui, { persona: 'p-ana', equipos: ['eq-1'] });
const familia = (ui: ReactElement, tutelados = ['p-ana', 'p-luis']) =>
  renderComo('familiar', ui, { persona: 'p-fam', tutelados });
const coordinador = (ui: ReactElement) => renderComo('coordinador', ui, { persona: 'p-coord' });
const entrenador = (ui: ReactElement) =>
  renderComo('entrenador', ui, { persona: 'p-coach', equipos: ['eq-1'] });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HOY);
  resetDatos();
  resetDocumentos();
  vi.clearAllMocks();
  datos.equipos = datos.equipos?.map((e) =>
    e.uid === 'eq-1' ? { ...e, jugadores_uids: ['p-ana', 'p-luis', 'p-marta'] } : e,
  );
  datos.personas = datos.personas?.map((p) => {
    if (['p-ana', 'p-luis', 'p-marta'].includes(p.uid)) return { ...p, equipo_uid: 'eq-1' };
    return p.uid === 'p-otro' ? { ...p, equipo_uid: 'eq-2' } : p;
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Documentos de un jugador (§8.10)', () => {
  it('«Mis documentos»: primero los que requieren atención, con su caducidad', async () => {
    await jugadora(lista());
    await screen.findByTestId('documento-d-ana-1');
    const ids = screen
      .getAllByTestId(/^documento-d-[a-z]+-\d$/)
      .map((n) => (n.props as { testID: string }).testID);
    expect(ids).toEqual(['documento-d-ana-1', 'documento-d-ana-3', 'documento-d-ana-2']);
    expect(screen.getByTestId('documento-d-ana-1-caducidad')).toHaveTextContent(
      'Caduca en 15 días',
    );
    expect(screen.getByTestId('documento-d-ana-3-caducidad')).toHaveTextContent(/^Caducado el/);
    expect(screen.getByTestId('documento-d-ana-2-caducidad')).toHaveTextContent('Sin caducidad');
    expect(screen.getByTestId('documento-d-ana-2')).toHaveTextContent(/Seguro · Del .* · 2,5 MB/);
    expect(screen.getByTestId('documento-d-ana-1')).toHaveTextContent(/245 KB/);
    // El jugador no sube, ni edita, ni elimina; no ve los de otros.
    expect(screen.queryByTestId('btn-subir-documento')).toBeNull();
    expect(screen.queryByTestId('btn-editar-d-ana-1')).toBeNull();
    expect(screen.queryByTestId('btn-eliminar-d-ana-1')).toBeNull();
    expect(screen.queryByTestId('documento-d-luis-1')).toBeNull();
  });

  it('ver y descargar registran el acceso con el nombre del jugador', async () => {
    await jugadora(lista());
    await screen.findByTestId('btn-ver-d-ana-1');
    await press('btn-ver-d-ana-1');
    expect(documentosService.abrirDocumento).toHaveBeenCalledWith(
      'club-a',
      'u-1',
      documentoDe('d-ana-1'),
      'ver',
      'Ana López · Reconocimiento 2026',
    );
    await press('btn-descargar-d-ana-2');
    expect(documentosService.abrirDocumento).toHaveBeenLastCalledWith(
      'club-a',
      'u-1',
      documentoDe('d-ana-2'),
      'descargar',
      'Ana López · Seguro deportivo',
    );
  });

  it('si no se puede abrir, lo explica', async () => {
    vi.mocked(documentosService.abrirDocumento).mockRejectedValueOnce(
      new AppError('network', 'documentos.errores.descarga'),
    );
    await jugadora(lista());
    await screen.findByTestId('btn-ver-d-ana-3');
    await press('btn-ver-d-ana-3');
    expect(await screen.findByTestId('documentos-error')).toHaveTextContent(
      'No se pudo descargar el documento. Comprueba la conexión.',
    );
  });

  it('el familiar elige el tutelado y sube documentos suyos', async () => {
    await familia(lista());
    expect(await screen.findByTestId('documento-d-ana-1')).toBeOnTheScreen();
    await press('documentos-tutelado-p-luis');
    expect(await screen.findByTestId('documento-d-luis-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('documento-d-ana-1')).toBeNull();
    expect(screen.getByTestId('documento-d-luis-1-caducidad')).toHaveTextContent(/^Caduca el/);
    await press('btn-subir-documento');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('DocumentoForm', {
      jugadorUid: 'p-luis',
    });
  });

  it('desde la notificación abre el jugador del documento y lo destaca', async () => {
    await familia(lista({ documentoId: 'd-luis-1' }));
    expect(await screen.findByTestId('documento-d-luis-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('documento-d-ana-1')).toBeNull();
    expect(documentosService.subscribeDocumento).toHaveBeenCalledWith(
      'club-a',
      'd-luis-1',
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('sin tutelados no hay nada que mostrar', async () => {
    await familia(lista(), []);
    expect(await screen.findByTestId('documentos-sin-jugador')).toBeOnTheScreen();
    expect(screen.queryByTestId('btn-subir-documento')).toBeNull();
  });

  it('un jugador sin documentos ve el estado vacío', async () => {
    await coordinador(lista({ jugadorUid: 'p-marta' }));
    expect(await screen.findByTestId('documentos-vacio')).toHaveTextContent(
      /Sube el reconocimiento médico/,
    );
    expect(screen.getByTestId('documentos-jugador')).toHaveTextContent('Marta Gil');
  });

  it('el entrenador ve y descarga, pero no sube ni gestiona', async () => {
    await entrenador(lista({ jugadorUid: 'p-ana' }));
    expect(await screen.findByTestId('btn-ver-d-ana-1')).toBeOnTheScreen();
    expect(screen.getByTestId('documentos-jugador')).toHaveTextContent('Ana López');
    expect(screen.queryByTestId('btn-subir-documento')).toBeNull();
    expect(screen.queryByTestId('btn-eliminar-d-ana-1')).toBeNull();
  });

  it('el coordinador edita y elimina (con confirmación)', async () => {
    const { contexts } = await coordinador(lista({ jugadorUid: 'p-ana' }));
    await screen.findByTestId('btn-editar-d-ana-2');
    await press('btn-editar-d-ana-2');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('DocumentoForm', {
      jugadorUid: 'p-ana',
      documentoId: 'd-ana-2',
    });
    await press('btn-eliminar-d-ana-2');
    const modal = screen.getByTestId('modal-eliminar-documento');
    expect(modal).toHaveTextContent(/Se eliminará «Seguro deportivo» de Ana López/);
    await fireEvent.press(within(modal).getByText('Eliminar'));
    await waitFor(() =>
      expect(documentosService.eliminarDocumento).toHaveBeenCalledWith(
        'club-a',
        'u-1',
        documentoDe('d-ana-2'),
      ),
    );
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'documentos.eliminar.hecho',
    });
  });
});

describe('Subir o editar un documento (§8.10)', () => {
  it('el familiar sube una foto: fichero obligatorio, nombre propuesto e ID fijo', async () => {
    const { contexts } = await familia(form({ jugadorUid: 'p-ana' }));
    await screen.findByTestId('btn-guardar-documento');
    await press('btn-guardar-documento');
    expect(screen.getByTestId('documento-error-fichero')).toHaveTextContent(
      'Elige una foto o un PDF.',
    );
    expect(screen.getByTestId('input-nombre-documento-error')).toBeOnTheScreen();

    await press('btn-origen-camara');
    expect(ficherosService.elegirFicheroDocumento).toHaveBeenCalledWith('camara');
    expect(await screen.findByTestId('documento-fichero-elegido')).toHaveTextContent(
      'foto.jpg · 500 KB',
    );
    expect(screen.getByTestId('input-nombre-documento').props.value).toBe('foto');
    await type('input-nombre-documento', 'Seguro 2026');
    await press('documento-tipo-seguro');
    await press('btn-guardar-documento');
    await waitFor(() => expect(documentosService.subirDocumento).toHaveBeenCalled());
    expect(vi.mocked(documentosService.subirDocumento).mock.calls[0]).toEqual([
      'club-a',
      'u-1',
      'nuevo-1',
      {
        tipo: 'seguro',
        nombre: 'Seguro 2026',
        fecha_documento: HOY,
        caduca_en: null,
        jugador_uid: 'p-ana',
        equipo_uid: 'eq-1',
        subido_por: 'p-fam',
      },
      fotoElegida,
    ]);
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'documentos.form.subido',
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('un reintento usa el mismo ID; otro fichero estrena ID', async () => {
    vi.mocked(documentosService.subirDocumento).mockRejectedValueOnce(
      new AppError('network', 'errors.network'),
    );
    await familia(form({ jugadorUid: 'p-ana' }));
    await screen.findByTestId('btn-origen-pdf');
    await press('btn-origen-pdf');
    await screen.findByTestId('documento-fichero-elegido');
    await press('btn-guardar-documento');
    expect(await screen.findByTestId('form-error')).toHaveTextContent(/No hay conexión/);
    await press('btn-guardar-documento');
    await waitFor(() => expect(documentosService.subirDocumento).toHaveBeenCalledTimes(2));
    const ids = vi.mocked(documentosService.subirDocumento).mock.calls.map((c) => c[2]);
    expect(ids).toEqual(['nuevo-1', 'nuevo-1']);
    await press('btn-origen-galeria');
    await waitFor(() => expect(documentosService.nuevoDocumentoId).toHaveBeenCalledTimes(2));
  });

  it('sin permiso para la cámara lo explica; cancelar no cambia nada', async () => {
    vi.mocked(ficherosService.elegirFicheroDocumento)
      .mockResolvedValueOnce({ status: 'denegado' })
      .mockResolvedValueOnce({ status: 'cancelado' });
    await coordinador(form({ jugadorUid: 'p-ana' }));
    await screen.findByTestId('btn-origen-camara');
    await press('btn-origen-camara');
    expect(await screen.findByTestId('form-error')).toHaveTextContent(/No hay permiso/);
    await press('btn-origen-galeria');
    expect(screen.queryByTestId('documento-fichero-elegido')).toBeNull();
    expect(documentosService.nuevoDocumentoId).not.toHaveBeenCalled();
  });

  it('un fallo inesperado al preparar el fichero tiene su mensaje', async () => {
    vi.mocked(ficherosService.elegirFicheroDocumento).mockRejectedValueOnce(new Error('x'));
    await familia(form({ jugadorUid: 'p-ana' }));
    await screen.findByTestId('btn-origen-galeria');
    await press('btn-origen-galeria');
    expect(await screen.findByTestId('form-error')).toHaveTextContent(
      'No se pudo preparar el fichero. Prueba con otro.',
    );
  });

  it('la caducidad no puede ser anterior a la fecha y se puede quitar', async () => {
    await coordinador(form({ jugadorUid: 'p-ana' }));
    await screen.findByTestId('btn-origen-pdf');
    await press('btn-origen-pdf');
    await screen.findByTestId('documento-fichero-elegido');
    await press('input-caducidad-documento');
    await fireEvent(
      screen.getByTestId('input-caducidad-documento-picker'),
      'valueChange',
      {},
      new Date(2026, 1, 1),
    );
    await press('input-caducidad-documento-done');
    await press('btn-guardar-documento');
    expect(screen.getByTestId('input-caducidad-documento-error')).toHaveTextContent(
      'La caducidad no puede ser anterior a la fecha del documento.',
    );
    await press('btn-quitar-caducidad');
    expect(screen.queryByTestId('btn-quitar-caducidad')).toBeNull();
    await press('btn-guardar-documento');
    await waitFor(() => expect(documentosService.subirDocumento).toHaveBeenCalled());
    expect(vi.mocked(documentosService.subirDocumento).mock.calls[0]?.[3]).toMatchObject({
      caduca_en: null,
      subido_por: 'p-coord',
    });
  });

  it('el coordinador edita los datos sin tocar el fichero', async () => {
    const { contexts } = await coordinador(form({ jugadorUid: 'p-ana', documentoId: 'd-ana-1' }));
    expect((await screen.findByTestId('input-nombre-documento')).props.value).toBe(
      'Reconocimiento 2026',
    );
    expect(screen.queryByTestId('documento-fichero')).toBeNull();
    await type('input-nombre-documento', '  Reconocimiento médico 2026 ');
    await press('documento-tipo-informe');
    await press('btn-guardar-documento');
    await waitFor(() => expect(documentosService.editarDocumento).toHaveBeenCalled());
    expect(vi.mocked(documentosService.editarDocumento).mock.calls[0]).toEqual([
      'club-a',
      'u-1',
      'd-ana-1',
      {
        tipo: 'informe',
        nombre: 'Reconocimiento médico 2026',
        fecha_documento: new Date(2026, 1, 20),
        caduca_en: new Date(2026, 2, 25),
      },
    ]);
    expect(contexts.notifications.showProfileNotification).toHaveBeenCalledWith({
      kind: 'success',
      messageKey: 'documentos.form.guardado',
    });
  });

  it('solo el coordinador edita y solo él o la familia del jugador suben', async () => {
    await familia(form({ jugadorUid: 'p-ana', documentoId: 'd-ana-1' }));
    expect(await screen.findByTestId('documento-form-bloqueado')).toHaveTextContent(
      'No puedes subir ni editar documentos de este jugador.',
    );
  });

  it('un jugador no sube los suyos', async () => {
    await jugadora(form({ jugadorUid: 'p-ana' }));
    expect(await screen.findByTestId('documento-form-bloqueado')).toBeOnTheScreen();
  });

  it('un familiar no sube los de un jugador que no tutela', async () => {
    await familia(form({ jugadorUid: 'p-marta' }));
    expect(await screen.findByTestId('documento-form-bloqueado')).toBeOnTheScreen();
  });

  it('un documento que ya no existe', async () => {
    await coordinador(form({ jugadorUid: 'p-ana', documentoId: 'borrado' }));
    expect(await screen.findByTestId('documento-form-bloqueado')).toHaveTextContent(
      'El documento ya no existe.',
    );
  });
});

describe('Documentos del equipo y del club (§8.10)', () => {
  it('el entrenador ve su plantilla, con los que requieren atención primero', async () => {
    await entrenador(<DocumentosEquipoScreen />);
    expect(await screen.findByTestId('documentos-jugador-p-ana-estado')).toHaveTextContent(
      'Caducado',
    );
    expect(screen.getByTestId('documentos-jugador-p-luis-estado')).toHaveTextContent('Al día');
    expect(screen.getByTestId('documentos-jugador-p-marta-estado')).toHaveTextContent(
      'Sin documentos',
    );
    expect(screen.getByTestId('documentos-jugador-p-ana')).toHaveTextContent(/3 documentos/);
    const orden = screen
      .getAllByTestId(/^documentos-jugador-p-[a-z]+$/)
      .map((n) => (n.props as { testID: string }).testID);
    expect(orden).toEqual([
      'documentos-jugador-p-ana',
      'documentos-jugador-p-marta',
      'documentos-jugador-p-luis',
    ]);
    expect(documentosService.subscribeDocumentosJugadores).toHaveBeenCalledWith(
      'club-a',
      ['p-ana', 'p-luis', 'p-marta'],
      expect.any(Function),
      expect.any(Function),
    );
    await press('documentos-filtro-atencion');
    expect(screen.getByTestId('documentos-jugador-p-ana')).toBeOnTheScreen();
    expect(screen.queryByTestId('documentos-jugador-p-luis')).toBeNull();
    await press('documentos-jugador-p-ana');
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Documentos', { jugadorUid: 'p-ana' });
  });

  it('el coordinador ve todo el club y filtra por equipo', async () => {
    await coordinador(<DocumentosEquipoScreen />);
    expect(await screen.findByTestId('documentos-jugador-p-otro')).toHaveTextContent(/Alevín A/);
    expect(screen.getByTestId('documentos-jugador-p-ana')).toHaveTextContent(/Infantil A/);
    expect(documentosService.subscribeDocumentosClub).toHaveBeenCalled();
    await press('documentos-equipo-filtro-eq-2');
    expect(screen.getByTestId('documentos-jugador-p-otro')).toBeOnTheScreen();
    expect(screen.queryByTestId('documentos-jugador-p-ana')).toBeNull();
    await press('documentos-filtro-atencion');
    expect(screen.getByTestId('documentos-equipo-vacio')).toHaveTextContent(
      'Ningún documento caducado ni a punto de caducar.',
    );
  });

  it('un entrenador sin equipo activo', async () => {
    await renderComo('entrenador', <DocumentosEquipoScreen />, { persona: 'p-coach2' });
    expect(await screen.findByTestId('documentos-sin-equipo')).toBeOnTheScreen();
  });
});
