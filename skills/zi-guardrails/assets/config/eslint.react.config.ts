import js from '@eslint/js';
import oxcParser from 'eslint-parser-oxc';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

import noSourceComments from './scripts/checks/no-source-comments-rule.ts';

const CODE_FILES = ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'];

const RAW_EFFECT_MESSAGE =
  '禁止直接使用 useEffect / useLayoutEffect。副作用优先放到事件处理器里，或用渲染期派生代替；只有与 React 之外的系统同步、并且已列入本文件允许清单的文件才可以使用。';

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
    extends: [reactHooks.configs.flat.recommended],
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
        {
          selector: "CallExpression[callee.name='useEffect']",
          message: RAW_EFFECT_MESSAGE,
        },
        {
          selector: "CallExpression[callee.name='useLayoutEffect']",
          message: RAW_EFFECT_MESSAGE,
        },
        {
          selector: "MemberExpression[object.name='React'][property.name=/^use(Layout)?Effect$/]",
          message: RAW_EFFECT_MESSAGE,
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react',
              importNames: ['useEffect', 'useLayoutEffect'],
              message: RAW_EFFECT_MESSAGE,
            },
          ],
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
