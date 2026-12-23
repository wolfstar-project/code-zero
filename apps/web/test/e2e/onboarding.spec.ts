import type { InstallationView } from '@code-zero/api';

import { seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

/** The Installation the callback attached, as `installations.list` then answers it. */
const INSTALLED: InstallationView = {
  id: '42',
  provider: 'github',
  externalId: '100',
  accountLogin: 'acme',
  accountType: 'Organization',
  suspended: false,
};

const TASKS_PATH = /\/tasks$/u;
const HOME_PATH = /\/$/u;

test.describe('Onboarding', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthSession(page, true);
  });

  test('shows 0 of 3 steps done, with the Dashboard navigation usable', async ({ page, goto }) => {
    await seedDashboard(page, 'empty');
    await goto('/', { waitUntil: 'networkidle' });

    await expect(page.getByText('0 of 3 done')).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Tasks' })
      .click();
    await expect(page).toHaveURL(TASKS_PATH);
  });

  test('opens the chooser after an Installation, and counts the chosen repository', async ({
    page,
    goto,
  }) => {
    await seedDashboard(page, 'empty', { 'installations.list': [INSTALLED] });
    await goto('/?installation=42', { waitUntil: 'networkidle' });

    const dialog = page.getByRole('dialog', { name: 'Choose repositories' });
    await dialog.getByRole('checkbox', { name: 'acme/api' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText('2 of 3 done')).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toBeFocused();
    await expect(page).toHaveURL(HOME_PATH);
  });

  test('keeps a keyboard user on the checklist after the step button is gone', async ({
    page,
    goto,
  }) => {
    await seedDashboard(page, 'empty', { 'installations.list': [INSTALLED] });
    await goto('/', { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: 'Choose repositories' }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Choose repositories' });
    await dialog.getByRole('checkbox', { name: 'acme/api' }).press('Space');
    await dialog.getByRole('button', { name: 'Save' }).press('Enter');

    await expect(dialog).toBeHidden();
    await expect(page.locator('[aria-current="step"]')).toBeFocused();
  });

  test('fits a phone, with 44 px targets', async ({ page, goto }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'empty');
    await goto('/', { waitUntil: 'networkidle' });

    const install = page.getByRole('button', { name: 'Install the GitHub App' });
    await expect(install).toBeVisible();
    expect((await install.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    expect(
      await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth),
    ).toBeLessThanOrEqual(0);
  });
});
