import js from '@eslint/js';
import oxcParser from 'eslint-parser-oxc';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

import noSourceComments from './scripts/checks/no-source-comments-rule.ts';

const CODE_FILES = ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'];

export default defineConfig([
  globalIgnores(['dist/**', 'node_modules/**', 'coverage/**', '.agents/**', '.claude/**', '.cursor/**', '.fuzz/**']),
  {
    files: CODE_FILES,
    languageOptions: {
      parser: oxcParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
    plugins: {
      'source-comments': { rules: { 'no-comments': noSourceComments } },
    },
    rules: {
      ...js.configs.recommended.rules,
      curly: ['error', 'all'],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-debugger': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
      'no-undef': 'off',
      'no-redeclare': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSAnyKeyword',
          message: '禁止 any：请写出具体类型；边界数据用 unknown 并在入口处收窄。',
        },
        {
          selector: 'TSAsExpression > TSUnknownKeyword',
          message: '禁止 `as unknown as` 双重断言：请在边界处解析而不是强转。',
        },
      ],
    },
  },
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    languageOptions: { globals: globals.browser },
    rules: { 'source-comments/no-comments': 'error' },
  },
  {
    files: ['scripts/**/*.ts', '*.config.ts', '*.config.js'],
    languageOptions: { globals: globals.node },
    rules: { 'no-console': 'off' },
  },
  {
    files: ['tests/**/*.{js,jsx,ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { 'no-console': 'off' },
  },
]);
