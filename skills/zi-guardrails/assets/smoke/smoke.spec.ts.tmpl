import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const ARTIFACTS = path.resolve(process.cwd(), '.screenshots/smoke');

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test('应用可加载', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  const response = await page.goto('/');
  expect(response?.status() ?? 500).toBeLessThan(400);
  await expect(page.locator('body')).toBeVisible();
  await expect(page).not.toHaveTitle(/404|not found/i);
  expect(consoleErrors).toEqual([]);
  await page.screenshot({ path: path.join(ARTIFACTS, 'smoke.png'), fullPage: true });
});
