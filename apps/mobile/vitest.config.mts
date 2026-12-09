import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const rnMock = fileURLToPath(new URL('./test/mocks/react-native.mts', import.meta.url));

// Los tests describen un móvil en España: la misma zona horaria en cualquier máquina (la CI
// corre en UTC). Los procesos de los tests (`forks`) la heredan al arrancar.
process.env.TZ = 'Europe/Madrid';

export default defineConfig({
  resolve: {
    // Solo la importación exacta `react-native`; `react-native/package.json` o
    // `react-native-svg` no se ven afectados.
    alias: [{ find: /^react-native$/, replacement: rnMock }],
  },
  test: {
    environment: 'node',
    pool: 'forks',
    // RNTL 14 usa `expect`/`afterEach` globales para registrar matchers y cleanup.
    globals: true,
    setupFiles: ['./test/setup/register-rn-mock.ts', './vitest.setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/*.d.ts'],
      thresholds: {
        'src/domain/**': { lines: 90 },
        'src/services/**': { lines: 70 },
        'src/**/use*ViewModel.ts': { lines: 70 },
      },
    },
  },
});
