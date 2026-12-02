import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function normalizeContent(text) {
  return text.replace(/\r\n?/gu, '\n').replace(/\n+$/u, '');
}

export function readAssetContent(asset) {
  return asset.content ?? readFileSync(asset.source, 'utf8');
}

export function classify(root, assets) {
  const plan = { write: [], ready: [], conflicts: [] };

  for (const asset of assets) {
    const target = resolve(root, asset.path);
    const desired = normalizeContent(readAssetContent(asset));

    if (!existsSync(target)) {
      plan.write.push(asset);
      continue;
    }

    const current = normalizeContent(readFileSync(target, 'utf8'));
    if (current === desired) {
      plan.ready.push(asset);
    } else {
      plan.conflicts.push({ asset, reason: 'differs' });
    }
  }

  return plan;
}
