import type { ReactNode } from 'react';

import { inicioBlocksFor, type InicioBlock } from '../../domain/roles';
import { useI18n } from '../../i18n';
import type { Rol } from '../../models';
import { AppText, Card, EmptyState, Screen, type IconName } from '../../ui/components';
import { ActivarPushCard } from '../bandeja/PushPermiso';
import { FormulariosPendientes } from '../bienestar/BienestarSeccion';
import { InicioEventos, TuteladosEventos } from '../calendario/InicioEventos';
import { PartidoEnCurso } from '../partido/PartidoEnCurso';
import {
  ConvocatoriasPendientes,
  ConvocatoriasRespuesta,
} from '../convocatorias/MisConvocatoriasScreen';

const BLOCK_ICON: Record<InicioBlock, IconName> = {
  kpisClub: 'stats-chart-outline',
  accesosRapidos: 'flash-outline',
  identidadClub: 'shirt-outline',
  proximosEventos: 'calendar-outline',
  convocatoriasRespuesta: 'people-outline',
  alertasBienestarSalud: 'medkit-outline',
  partidoEnCurso: 'football-outline',
  eventosHoy: 'today-outline',
  proximoEvento: 'calendar-outline',
  convocatoriasPendientes: 'mail-outline',
  formulariosPendientes: 'clipboard-outline',
  tarjetasTutelados: 'people-circle-outline',
};

/** Bloques con contenido propio (Fases 4–7: eventos, convocatorias, bienestar y partido); el resto, en sus fases. */
const CONTENIDO: Partial<Record<InicioBlock, () => ReactNode>> = {
  proximosEventos: () => <InicioEventos modo="proximos" />,
  eventosHoy: () => <InicioEventos modo="hoy" />,
  proximoEvento: () => <InicioEventos modo="siguiente" />,
  tarjetasTutelados: () => <TuteladosEventos />,
  convocatoriasRespuesta: () => <ConvocatoriasRespuesta />,
  convocatoriasPendientes: () => <ConvocatoriasPendientes />,
  formulariosPendientes: () => <FormulariosPendientes />,
  partidoEnCurso: () => <PartidoEnCurso />,
};

/**
 * Esqueleto común de la pestaña Inicio de cada rol (§8.9). Cada rol solo muestra sus bloques
 * (RF-011); los que aún no tienen datos muestran un estado vacío hasta su fase.
 */
export function RolePanelLayout({ rol }: { rol: Rol }) {
  const { t } = useI18n();
  return (
    <Screen testID={`panel-${rol}`} edges={['left', 'right']}>
      <AppText variant="title" accessibilityRole="header">
        {t(`panels.title.${rol}`)}
      </AppText>
      <ActivarPushCard />
      {inicioBlocksFor(rol).map((block) => (
        <Card key={block} title={t(`panels.blocks.${block}`)} testID={`block-${block}`}>
          {CONTENIDO[block]?.() ?? (
            <EmptyState icon={BLOCK_ICON[block]} title={t('panels.blockEmpty')} />
          )}
        </Card>
      ))}
    </Screen>
  );
}
