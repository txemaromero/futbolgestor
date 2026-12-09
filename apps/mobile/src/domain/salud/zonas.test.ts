import { describe, expect, it } from 'vitest';

import en from '../../i18n/en.json';
import es from '../../i18n/es.json';
import {
  erroresZona,
  esCodigoZona,
  OTRA_ZONA,
  REGIONES,
  regionDe,
  ZONAS,
  zonaAInput,
  zonaGuardada,
} from './zonas';

describe('catálogo de zonas (BL-15)', () => {
  it('36 zonas sin repetir, por región, con el lado izquierdo antes que el derecho', () => {
    const codigos = ZONAS.map((z) => z.codigo);
    expect(codigos).toHaveLength(36);
    expect(new Set(codigos).size).toBe(36);
    expect([...new Set(ZONAS.map((z) => z.region))]).toEqual(REGIONES);
    expect(codigos.slice(0, 7)).toEqual([
      'cabeza',
      'cuello',
      'pecho',
      'abdomen',
      'espalda_alta',
      'espalda_baja',
      'hombro_izq',
    ]);
    expect(codigos.indexOf('rodilla_izq') + 1).toBe(codigos.indexOf('rodilla_der'));
    expect(regionDe('tobillo_der')).toBe('piernas_pies');
    expect(regionDe('isquiotibiales_izq')).toBe('cadera_muslos');
  });

  it('cada zona y región tiene su nombre en los dos idiomas', () => {
    for (const idioma of [es, en]) {
      for (const z of ZONAS) expect(idioma.salud.zonas[z.codigo]).toBeTruthy();
      for (const r of REGIONES) expect(idioma.salud.regiones[r]).toBeTruthy();
      expect(idioma.salud.zonas[OTRA_ZONA]).toBeTruthy();
    }
    expect(es.salud.zonas.rodilla_der).toBe('Rodilla derecha');
    expect(en.salud.zonas.rodilla_der).toBe('Right knee');
  });

  it('solo los códigos del catálogo son zonas', () => {
    expect(esCodigoZona('rodilla_der')).toBe(true);
    expect(esCodigoZona('cabeza')).toBe(true);
    expect(esCodigoZona('rodilla')).toBe(false);
    expect(esCodigoZona('cabeza_izq')).toBe(false);
    expect(esCodigoZona(OTRA_ZONA)).toBe(false);
    expect(esCodigoZona(undefined)).toBe(false);
  });
});

describe('la zona en un formulario', () => {
  it('lo guardado se elige si es de la lista y va a «Otra» si es un texto (también el de antes)', () => {
    expect(zonaAInput('rodilla_der')).toEqual({ zona: 'rodilla_der', otra: '' });
    expect(zonaAInput(' Isquiotibial ')).toEqual({ zona: OTRA_ZONA, otra: 'Isquiotibial' });
    expect(zonaAInput(undefined)).toEqual({ zona: '', otra: '' });
    expect(zonaAInput('  ')).toEqual({ zona: '', otra: '' });
  });

  it('se guarda el código, el texto de «Otra» o nada', () => {
    expect(zonaGuardada({ zona: 'tobillo_izq', otra: 'ignorado' })).toBe('tobillo_izq');
    expect(zonaGuardada({ zona: OTRA_ZONA, otra: ' Dedo del pie ' })).toBe('Dedo del pie');
    expect(zonaGuardada({ zona: OTRA_ZONA, otra: ' ' })).toBeUndefined();
    expect(zonaGuardada({ zona: '', otra: '' })).toBeUndefined();
    for (const valor of ['pie_der', 'Muñeca']) {
      expect(zonaGuardada(zonaAInput(valor))).toBe(valor);
    }
  });

  it('errores: falta, no es de la lista, falta el texto de «Otra» o es demasiado largo', () => {
    expect(erroresZona({ zona: '', otra: '' }, true)).toEqual({ zona: 'salud.errores.zona' });
    expect(erroresZona({ zona: '', otra: '' }, false)).toEqual({});
    expect(erroresZona({ zona: 'rodilla', otra: '' }, false)).toEqual({
      zona: 'salud.errores.zona',
    });
    expect(erroresZona({ zona: OTRA_ZONA, otra: '' }, false)).toEqual({
      otra: 'salud.errores.zonaOtra',
    });
    expect(erroresZona({ zona: OTRA_ZONA, otra: 'x'.repeat(81) }, true)).toEqual({
      otra: 'validation.tooLong',
    });
    expect(erroresZona({ zona: OTRA_ZONA, otra: 'x'.repeat(80) }, true)).toEqual({});
    expect(erroresZona({ zona: 'cuello', otra: '' }, true)).toEqual({});
  });
});
