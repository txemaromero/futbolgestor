// Tipos de los matchers de @testing-library/react-native (toBeOnTheScreen, toHaveTextContent…)
// para Vitest. RNTL solo declara la extensión para Jest.
import type { JestNativeMatchers } from '@testing-library/react-native/dist/matchers/types';

declare module 'vitest' {
  // Declaration merging: debe repetir la firma exacta de Vitest (incluido T) y no añade miembros.
  /* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars */
  interface Matchers<
    R extends void | Promise<void> = void | Promise<void>,
    T = unknown,
  > extends JestNativeMatchers<R> {}
  /* eslint-enable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars */
}
