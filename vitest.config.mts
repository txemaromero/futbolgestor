import { defineConfig } from 'vitest/config';

// Configuración de Vitest de la raíz: tests de reglas de Firestore/Storage contra el emulador.
// Se ejecuta con `npm run test:rules` (firebase emulators:exec … "vitest run tests/rules").
export default defineConfig({
  test: {
    environment: 'node',
    pool: 'forks',
    include: ['tests/rules/**/*.test.ts'],
    // Todos los ficheros comparten el mismo emulador: sin paralelismo entre ficheros.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
