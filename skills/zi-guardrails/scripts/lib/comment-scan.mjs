import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const COMPONENT_EXTENSIONS = ['.vue', '.svelte'];

export function isEslintDirective(text) {
  return /^\s*eslint(?:-|:|\s|$)/u.test(text);
}

export function isTripleSlashReference(text) {
  return /^\s*\/\s*<reference\b/u.test(text);
}

function regexAllowed(previous) {
  if (previous === '') {
    return true;
  }
  if (/[)}\]\w$]/u.test(previous)) {
    return false;
  }
  return true;
}

export function scanCodeComments(source) {
  const comments = [];
  let index = 0;
  let mode = 'code';
  let codeDepth = 0;
  const interpolation = [];
  let previous = '';

  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];

    if (mode === 'code') {
      if (char === '/' && next === '/') {
        const start = index + 2;
        const lineEnd = source.indexOf('\n', start);
        const end = lineEnd === -1 ? source.length : lineEnd;
        comments.push({ kind: 'line', text: source.slice(start, end) });
        index = end;
        continue;
      }
      if (char === '/' && next === '*') {
        const start = index + 2;
        const close = source.indexOf('*/', start);
        const end = close === -1 ? source.length : close;
        comments.push({ kind: 'block', text: source.slice(start, end) });
        index = close === -1 ? source.length : close + 2;
        continue;
      }
      if (char === "'" || char === '"') {
        mode = char;
        index += 1;
        continue;
      }
      if (char === '`') {
        mode = 'template';
        index += 1;
        continue;
      }
      if (char === '/' && regexAllowed(previous)) {
        mode = 'regex';
        index += 1;
        continue;
      }
      if (char === '{') {
        codeDepth += 1;
      } else if (char === '}') {
        if (interpolation.length > 0 && interpolation[interpolation.length - 1] === codeDepth) {
          interpolation.pop();
          mode = 'template';
          index += 1;
          continue;
        }
        codeDepth -= 1;
      }
      if (!/\s/u.test(char)) {
        previous = char;
      }
      index += 1;
      continue;
    }

    if (mode === 'template') {
      if (char === '\\') {
        index += 2;
        continue;
      }
      if (char === '`') {
        mode = 'code';
        index += 1;
        continue;
      }
      if (char === '$' && next === '{') {
        interpolation.push(codeDepth);
        mode = 'code';
        index += 2;
        continue;
      }
      index += 1;
      continue;
    }

    if (mode === 'regex') {
      if (char === '\\') {
        index += 2;
        continue;
      }
      if (char === '[') {
        index += 1;
        while (index < source.length && source[index] !== ']') {
          index += source[index] === '\\' ? 2 : 1;
        }
        index += 1;
        continue;
      }
      if (char === '/') {
        mode = 'code';
        previous = '/';
        index += 1;
        continue;
      }
      if (char === '\n') {
        mode = 'code';
        index += 1;
        continue;
      }
      index += 1;
      continue;
    }

    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === mode) {
      mode = 'code';
      index += 1;
      continue;
    }
    if (char === '\n') {
      mode = 'code';
    }
    index += 1;
  }

  return comments;
}

export function countCodeComments(source) {
  return scanCodeComments(source).filter(
    (comment) => !isEslintDirective(comment.text) && !isTripleSlashReference(comment.text),
  ).length;
}

export function countCssComments(source) {
  let count = 0;
  let index = 0;
  let quote = null;

  while (index < source.length) {
    const char = source[index];

    if (quote !== null) {
      if (char === '\\') {
        index += 2;
        continue;
      }
      if (char === quote) {
        quote = null;
      }
      index += 1;
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      index += 1;
      continue;
    }

    if (char === '/' && source[index + 1] === '*') {
      count += 1;
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        index += 1;
      }
      index += 2;
      continue;
    }

    index += 1;
  }

  return count;
}

function walk(directory) {
  const entries = readdirSync(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(path));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

export function scanComments(root) {
  const result = {
    sourceComments: 0,
    cssComments: 0,
    uncovered: COMPONENT_EXTENSIONS.map((ext) => ({ ext, count: 0 })),
  };

  const src = join(root, 'src');
  if (!existsSync(src)) {
    return result;
  }

  for (const path of walk(src)) {
    const lower = path.toLowerCase();

    if (lower.endsWith('.css')) {
      result.cssComments += countCssComments(readFileSync(path, 'utf8'));
      continue;
    }

    const component = COMPONENT_EXTENSIONS.find((ext) => lower.endsWith(ext));
    if (component !== undefined) {
      const entry = result.uncovered.find((item) => item.ext === component);
      entry.count += 1;
      continue;
    }

    const codeExt = [...CODE_EXTENSIONS].find((ext) => lower.endsWith(ext));
    if (codeExt !== undefined) {
      result.sourceComments += countCodeComments(readFileSync(path, 'utf8'));
    }
  }

  return result;
}
