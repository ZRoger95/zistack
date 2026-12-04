import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const STYLE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.vue'];
const MIN_SAMPLE = 50;
const HIGH = 0.7;
const LOW = 0.3;

function isSkippableLine(line) {
  if (line === '') {
    return true;
  }
  return (
    line.startsWith('//') ||
    line.startsWith('/*') ||
    line.startsWith('*') ||
    line === '{' ||
    line === '}' ||
    line === '};' ||
    line === '),' ||
    line === ')' ||
    line === ']' ||
    line === '];' ||
    line === '});'
  );
}

export function probeSemiFromSources(sources) {
  let withSemi = 0;
  let total = 0;

  for (const source of sources) {
    for (const raw of source.split(/\r?\n/u)) {
      const line = raw.trim();
      if (isSkippableLine(line)) {
        continue;
      }
      total += 1;
      if (line.endsWith(';')) {
        withSemi += 1;
      }
    }
  }

  const ratio = total === 0 ? 0 : withSemi / total;
  const decided = total >= MIN_SAMPLE && (ratio >= HIGH || ratio <= LOW);

  return { semi: ratio >= HIGH, withSemi, total, decided };
}

function walk(directory) {
  const entries = readdirSync(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(path));
    } else if (entry.isFile() && STYLE_EXTENSIONS.some((ext) => path.toLowerCase().endsWith(ext))) {
      files.push(path);
    }
  }
  return files;
}

export function probeSemi(root) {
  const src = join(root, 'src');
  if (!existsSync(src)) {
    return { semi: true, withSemi: 0, total: 0, decided: false };
  }
  return probeSemiFromSources(walk(src).map((path) => readFileSync(path, 'utf8')));
}
