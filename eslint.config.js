// @ts-check
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Fronteras entre paquetes (docs/07, DT-002):
 * core <- application <- storage-sqlite <- apps/app
 * Cada paquete solo puede importar los que están a su izquierda.
 */
const boundary = (/** @type {string[]} */ forbidden, /** @type {string} */ why) => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: forbidden.map((group) => ({ group: [group, `${group}/*`], message: why })),
    },
  ],
});

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      'apps/app/android/**',
      '**/*.config.*',
      'eslint.config.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.es2022 },
    },
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
    },
  },
  {
    files: ['packages/core/src/**/*.ts'],
    rules: {
      ...boundary(
        [
          '@poker/application',
          '@poker/storage-sqlite',
          '@poker/app',
          'react',
          'sql.js',
          '@capacitor/*',
        ],
        'core es puro: solo puede importar @noble/hashes (docs/07, DT-002).',
      ),
      'no-restricted-globals': [
        'error',
        { name: 'crypto', message: 'core usa @noble/hashes, no WebCrypto.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'core es determinista.' },
        {
          object: 'Date',
          property: 'now',
          message: 'core no lee la hora: la recibe como parámetro.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'core no lee la hora: la recibe como parámetro.',
        },
      ],
    },
  },
  {
    files: ['packages/application/src/**/*.ts'],
    rules: boundary(
      ['@poker/storage-sqlite', '@poker/app', 'react', 'sql.js', '@capacitor/*'],
      'application solo depende de core y de sus puertos (docs/07, DT-002).',
    ),
  },
  {
    files: ['packages/storage-sqlite/src/**/*.ts'],
    rules: boundary(['@poker/app', 'react'], 'storage no conoce la interfaz (docs/07, DT-002).'),
  },
  {
    files: ['apps/app/src/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat['recommended-latest'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
);
