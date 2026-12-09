import { describe, expect, it } from 'vitest';

import { RUTAS_GESTION } from '../../coordinator/navigation';
import { gestionSectionsFor } from '../../domain/roles';
import { ROLES } from '../../models';

describe('Gestión: ninguna sección sin pantalla', () => {
  it.each(ROLES)('cada sección de %s abre una pantalla', (rol) => {
    const sinPantalla = gestionSectionsFor(rol).filter((s) => !RUTAS_GESTION[rol][s]);
    expect(sinPantalla).toEqual([]);
  });
});
