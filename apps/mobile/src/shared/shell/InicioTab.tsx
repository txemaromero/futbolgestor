import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';

import { useRole } from '../../contexts/RoleContext';
import { useI18n } from '../../i18n';
import type { Rol } from '../../models';
import { LoadingState } from '../../ui/components';

/** Paneles por rol con carga diferida (§5): solo se carga el del rol activo. */
const PANELS: Record<Rol, LazyExoticComponent<ComponentType>> = {
  coordinador: lazy(() => import('../../coordinator/CoordinatorPanel')),
  entrenador: lazy(() => import('../../entrenador/EntrenadorPanel')),
  ayudante: lazy(() => import('../../ayudante/AyudantePanel')),
  jugador: lazy(() => import('../../jugador/JugadorPanel')),
  familiar: lazy(() => import('../../familiar/FamiliarPanel')),
};

export function InicioTab() {
  const { t } = useI18n();
  const { activeRole } = useRole();
  if (!activeRole) return <LoadingState label={t('common.loading')} />;
  const Panel = PANELS[activeRole];
  return (
    <Suspense fallback={<LoadingState label={t('common.loading')} />}>
      <Panel />
    </Suspense>
  );
}
