// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');
const tseslint = require('typescript-eslint');

const FIREBASE_IMPORTS = {
  group: ['firebase', 'firebase/*', '@firebase/*'],
  message: 'MVVM (§5): solo los servicios (src/services) y src/firebase acceden a Firebase.',
};

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    ignores: ['dist/*', '.expo/*', 'coverage/*', 'android/*', 'ios/*', 'node_modules/*'],
  },
  // eslint-config-expo no cubre .mts (mock de react-native para Vitest).
  {
    files: ['**/*.mts'],
    plugins: { '@typescript-eslint': tseslint.plugin },
    languageOptions: { parser: tseslint.parser },
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.mts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': 'allow-with-description' }],
    },
  },
  // Capa View: componentes y pantallas no importan Firebase ni servicios (§5, §19).
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/App.tsx', 'src/contexts/**', 'src/firebase/**', 'src/**/*.test.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            FIREBASE_IMPORTS,
            {
              group: ['**/services', '**/services/*', '**/firebase', '**/firebase/*'],
              message: 'MVVM (§5): las Views usan su ViewModel (useXxxViewModel), nunca servicios.',
            },
          ],
        },
      ],
    },
  },
  // Capa Domain: funciones puras sin efectos ni dependencias de UI o datos.
  {
    files: ['src/domain/**/*.ts'],
    ignores: ['src/domain/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'domain/ es lógica pura (§5).' },
            { name: 'react-native', message: 'domain/ es lógica pura (§5).' },
          ],
          patterns: [
            FIREBASE_IMPORTS,
            { group: ['**/services', '**/services/*'], message: 'domain/ es lógica pura (§5).' },
          ],
        },
      ],
    },
  },
]);
