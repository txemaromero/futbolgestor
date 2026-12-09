import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    pool: 'forks',
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    // Los tests con el emulador abren la conexión en el primero de cada fichero.
    testTimeout: 30_000,
  },
});
