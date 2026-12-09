/**
 * Primer setup file de Vitest: redirige `react-native` al mock estricto también para las
 * librerías que Vitest no transforma (externalizadas) y que lo cargan con `require()`
 * nativo de Node, como @testing-library/react-native. El código de la app y los tests ya
 * lo reciben por `resolve.alias` (vitest.config.ts).
 *
 * Usa `module.registerHooks` (hooks síncronos de Node ≥ 22.15 / 24), que afectan a
 * `require` e `import`. Va en un fichero aparte porque los `import` se elevan: el hook
 * debe registrarse antes de que cualquier otro setup importe RNTL.
 */
import { registerHooks } from 'node:module';

const MOCK_URL = new URL('../mocks/react-native.mts', import.meta.url).href;

const flag = globalThis as typeof globalThis & { __futbolgestorRnMockHook?: boolean };

if (!flag.__futbolgestorRnMockHook) {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'react-native') {
        return { url: MOCK_URL, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });
  flag.__futbolgestorRnMockHook = true;
}
