import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

/**
 * Config ESLint de chordZIC — volontairement ciblée sur la CORRECTION,
 * pas sur le style (le style est déjà tenu par tsc et la relecture).
 *
 * Objectif : rendre visibles les fermetures périmées, les hooks mal placés
 * et les restes de debug. Les règles purement esthétiques sont laissées
 * de côté pour que `npx eslint src` reste un signal exploitable.
 */
export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'frontend_dist/**',
      'coverage/**',
      '*.config.js',
      '*.config.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.es2021,
      },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // --- Correction : hooks React ---
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',

      // --- Correction : TypeScript ---
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-non-null-assertion': 'warn',

      // --- Restes de debug ---
      'no-debugger': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],

      // Le code utilise `tsc` pour le typage : on évite le bruit redondant.
      'no-undef': 'off',
      'no-empty': ['warn', { allowEmptyCatch: true }],
      eqeqeq: ['warn', 'smart'],
    },
  },
  {
    // Les tests ont le droit d'utiliser console et des assertions non-null.
    files: ['**/*.test.ts', '**/*.test.tsx', 'src/test/**'],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
);
