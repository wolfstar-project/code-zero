import type { Page } from '@playwright/test';

import { BUSY_FIRST_ID, seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

const ACCOUNT_MENU_TRIGGER = /Signed in as/;

/** Theme and language live in the account menu at the foot of the sidebar. */
async function chooseFromAccountMenu(page: Page, entry: string): Promise<void> {
  await page.getByRole('button', { name: ACCOUNT_MENU_TRIGGER }).click();
  await page.getByRole('menuitem', { name: entry }).click();
}

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthSession(page, true);
  });

  test('renders the frontend dashboard without runtime or hydration errors', async ({
    page,
    goto,
    hydrationErrors,
    consoleErrors,
  }) => {
    const response = await goto('/', { waitUntil: 'networkidle' });

    expect(response).not.toBeNull();
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Control Plane', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No tasks recorded', level: 3 })).toBeVisible();
    expect(hydrationErrors).toHaveLength(0);
    expect(consoleErrors).toHaveLength(0);
  });

  test('shows seeded Tasks', async ({ page, goto }) => {
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    await expect(page.getByText(BUSY_FIRST_ID).first()).toBeVisible();
  });

  test('switches between persistent light and dark themes', async ({
    page,
    goto,
    hydrationErrors,
    consoleErrors,
  }) => {
    await page.addInitScript({
      content:
        "if (!localStorage.getItem('code-zero-color-mode')) localStorage.setItem('code-zero-color-mode', 'dark')",
    });
    await goto('/', { waitUntil: 'networkidle' });

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await chooseFromAccountMenu(page, 'Light theme');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await chooseFromAccountMenu(page, 'Dark theme');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(hydrationErrors).toHaveLength(0);
    expect(consoleErrors).toHaveLength(0);
  });

  test('translates the interface when the locale changes', async ({ page, goto }) => {
    await goto('/', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'No tasks recorded', level: 3 })).toBeVisible();

    await chooseFromAccountMenu(page, 'Italiano');

    await expect(
      page.getByRole('heading', { name: 'Nessun task registrato', level: 3 }),
    ).toBeVisible();
  });
});
