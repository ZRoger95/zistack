import js from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import oxcParser from 'eslint-parser-oxc';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

const ASSET_FILES = ['skills/zi-guardrails/assets/**/*.{js,mjs,cjs,ts}'];
const TEMPLATE_FILES = ['skills/zi-guardrails/assets/config/**/*.tmpl'];

const ASSET_RULES = {
  ...js.configs.recommended.rules,
  curly: ['error', 'all'],
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-console': 'off',
  'no-debugger': 'error',
  'no-var': 'error',
  'prefer-const': 'error',
  'no-unused-vars': 'off',
  '@typescript-eslint/no-unused-vars': [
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
};

const ASSET_LANGUAGE = {
  parser: oxcParser,
  ecmaVersion: 'latest',
  sourceType: 'module',
  globals: globals.node,
};

export default defineConfig([
  globalIgnores(['node_modules/**', 'coverage/**', '.agents/**', '.tmp/**']),
  {
    files: ASSET_FILES,
    languageOptions: ASSET_LANGUAGE,
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: ASSET_RULES,
  },
  {
    files: TEMPLATE_FILES,
    languageOptions: ASSET_LANGUAGE,
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: ASSET_RULES,
  },
]);
