import { cpSync, existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function defaultLink(source, destination) {
  symlinkSync(source, destination, process.platform === 'win32' ? 'junction' : 'dir');
}

export function installSkills(repoRoot, targetRoot, skills, opts = {}) {
  const link = opts.link ?? defaultLink;
  const extraDirs = opts.extraDirs ?? [];
  const result = { linked: [], copied: [], failed: [] };

  for (const name of skills) {
    const source = resolve(repoRoot, 'skills', name);
    if (!existsSync(source)) {
      result.failed.push({ name, path: source, reason: '源技能不存在' });
      continue;
    }

    for (const relative of [join('.agents', 'skills', name), ...extraDirs.map((dir) => join(dir, name))]) {
      const destination = resolve(targetRoot, relative);
      if (existsSync(destination)) {
        result.linked.push({ existing: true, name, path: destination });
        continue;
      }

      mkdirSync(dirname(destination), { recursive: true });
      try {
        link(source, destination);
        result.linked.push({ name, path: destination });
      } catch (error) {
        try {
          cpSync(source, destination, { recursive: true });
          result.copied.push({
            name,
            path: destination,
            reason: error instanceof Error ? error.message : String(error),
          });
        } catch (copyError) {
          result.failed.push({
            name,
            path: destination,
            reason: copyError instanceof Error ? copyError.message : String(copyError),
          });
        }
      }
    }
  }

  return result;
}
