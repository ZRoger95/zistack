import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ASSETS = join(SKILL_ROOT, 'assets');

function asset(relative, path) {
  return { path, source: join(ASSETS, relative) };
}

function assetWithContent(relative, path, content) {
  return { path, source: join(ASSETS, relative), content };
}

export function buildScripts(options, detection) {
  const withSet = new Set(options.with);
  const scripts = {
    lint: 'eslint . --max-warnings=0 && node --experimental-strip-types scripts/checks/check-css-comments.ts',
    'lint:fix': 'eslint . --fix',
    format: 'prettier --write .',
    'format:check': 'prettier --check .',
    test: 'vitest run --passWithNoTests',
    prepare: 'husky',
  };

  if (withSet.has('docs')) {
    scripts['check:docs'] = 'node --experimental-strip-types scripts/checks/check-doc-budget.ts';
  }
  if (detection.profile === 'ts') {
    scripts.typecheck = detection.hasVue ? 'vue-tsc --noEmit' : detection.hasSvelte ? 'svelte-check' : 'tsc --noEmit';
  }
  if (withSet.has('smoke')) {
    scripts.smoke = 'playwright test';
  }
  if (withSet.has('fuzz')) {
    scripts.fuzz = 'node --experimental-strip-types scripts/run-fuzz.ts';
  }
  if (withSet.has('pr-gate') && options.tools === 'gh') {
    scripts['pr:merge'] = 'node --experimental-strip-types scripts/checks/pr-merge.ts';
  }

  const chain = ['lint', 'format:check'];
  if (detection.profile === 'ts') {
    chain.push('typecheck');
  }
  chain.push('test');
  if (withSet.has('docs')) {
    chain.push('check:docs');
  }
  scripts.check = chain.map((name) => `npm run ${name}`).join(' && ');

  return scripts;
}

export function installDependencies(options, detection) {
  const deps = [
    'eslint',
    '@eslint/js',
    '@typescript-eslint/eslint-plugin',
    'eslint-parser-oxc',
    'globals',
    'jiti',
    'prettier',
    '@commitlint/cli',
    '@commitlint/config-conventional',
    'husky',
    'lint-staged',
    'vitest',
  ];
  if (detection.profile === 'ts') {
    deps.push('typescript', '@types/node');
    if (detection.hasVue) {
      deps.push('vue-tsc');
    }
    if (detection.hasSvelte) {
      deps.push('svelte-check');
    }
  }
  if (options.with.includes('react') && detection.hasReact) {
    deps.push('eslint-plugin-react-hooks');
  }
  if (options.with.includes('smoke')) {
    deps.push('@playwright/test');
  }
  if (options.with.includes('fuzz')) {
    deps.push('fast-check');
  }
  return deps;
}

function buildBootstrapPackage(options, detection) {
  const source = readFileSync(join(ASSETS, 'bootstrap', 'package.json'), 'utf8');
  const pkg = JSON.parse(source);
  pkg.scripts = buildScripts(options, detection);
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

export function listAssets(options, detection) {
  const withSet = new Set(options.with);
  const assets = [];

  assets.push(
    asset(
      withSet.has('react') && detection.hasReact
        ? 'config/eslint.react.config.ts.tmpl'
        : 'config/eslint.config.ts.tmpl',
      'eslint.config.ts',
    ),
    asset('config/prettierrc.json', '.prettierrc.json'),
    asset('config/prettierignore', '.prettierignore'),
    asset('config/commitlint.config.js', 'commitlint.config.js'),
    asset('config/husky/pre-commit', '.husky/pre-commit'),
    asset('config/husky/commit-msg', '.husky/commit-msg'),
    asset('checks/no-source-comments-rule.ts', 'scripts/checks/no-source-comments-rule.ts'),
    asset('checks/check-css-comments.ts', 'scripts/checks/check-css-comments.ts'),
  );

  if (withSet.has('docs')) {
    assets.push(
      asset('docs/AGENTS.md', 'AGENTS.md'),
      asset('docs/spec-template.md', 'docs/superpowers/specs/_template.md'),
      asset('docs/plan-template.md', 'docs/superpowers/plans/_template.md'),
      asset('checks/check-doc-budget.ts', 'scripts/checks/check-doc-budget.ts'),
    );
  }

  if (withSet.has('pr-gate') && options.tools !== 'none') {
    const ci = options.pm === 'pnpm' ? 'github/ci.pnpm.yml' : 'github/ci.npm.yml';
    assets.push(
      asset('github/pull_request_template.md', '.github/pull_request_template.md'),
      asset(ci, '.github/workflows/ci.yml'),
      asset('checks/check-pr-body.ts', 'scripts/checks/check-pr-body.ts'),
      asset('checks/lib/pr-body.ts', 'scripts/checks/lib/pr-body.ts'),
    );
    if (options.tools === 'gh') {
      assets.push(
        asset('checks/pr-merge.ts', 'scripts/checks/pr-merge.ts'),
        asset('checks/lib/pr-merge.ts', 'scripts/checks/lib/pr-merge.ts'),
      );
    }
  }

  if (withSet.has('smoke')) {
    assets.push(asset('smoke/smoke.spec.ts.tmpl', 'e2e/smoke.spec.ts'), asset('smoke/playwright.config.ts', 'playwright.config.ts'));
  }

  if (withSet.has('fuzz')) {
    const workflow = asset('fuzz/fuzz.yml', '.github/workflows/fuzz.yml');
    if (options.pm === 'pnpm') {
      workflow.content = readFileSync(workflow.source, 'utf8')
        .replaceAll('npm ci', 'pnpm install --frozen-lockfile')
        .replaceAll('npm run fuzz', 'pnpm run fuzz');
    }
    assets.push(
      asset('fuzz/fuzz-params.ts', 'scripts/fuzz-params.ts'),
      asset('fuzz/fuzz-report.ts', 'scripts/fuzz-report.ts'),
      asset('fuzz/run-fuzz.ts', 'scripts/run-fuzz.ts'),
      workflow,
    );
  }

  if (!detection.isNode) {
    assets.push(assetWithContent('bootstrap/package.json', 'package.json', buildBootstrapPackage(options, detection)));
    if (detection.profile === 'ts') {
      assets.push(asset('bootstrap/tsconfig.json', 'tsconfig.json'));
    }
  }

  return assets;
}
