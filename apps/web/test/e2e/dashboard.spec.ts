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
    await expect(page.getByRole('heading', { name: 'Inbox', level: 1 })).toBeVisible();
    await expect(page.getByText('Nothing needs you yet')).toBeVisible();
    expect(hydrationErrors).toHaveLength(0);
    expect(consoleErrors).toHaveLength(0);
  });

  test('shows seeded Tasks', async ({ page, goto }) => {
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    await expect(page.getByText(BUSY_FIRST_ID).first()).toBeVisible();
  });

  test('offers Approve and Reject in the inspector of a waiting Task', async ({ page, goto }) => {
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const inspector = page.locator('aside', { hasText: 'Task inspector' });
    // The state label and the log line of the last event both read `needs you`.
    await expect(inspector.getByText('needs you').first()).toBeVisible();
    await expect(inspector.getByRole('button', { name: 'Approve' })).toBeEnabled();
    await expect(inspector.getByRole('button', { name: 'Reject' })).toBeEnabled();
    await expect(inspector.getByRole('textbox')).toHaveAttribute('maxlength', '2000');
  });

  test('gives Approve and Reject a 44 px target on a phone', async ({ page, goto }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: `Review ${BUSY_FIRST_ID}` }).click();

    for (const name of ['Approve', 'Reject']) {
      const control = page
        .locator('aside', { hasText: 'Task inspector' })
        .getByRole('button', { name });
      await control.scrollIntoViewIfNeeded();
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('disables the decision for a member and says who decides', async ({ page, goto }) => {
    await seedDashboard(page, 'member');
    await goto('/', { waitUntil: 'networkidle' });

    const inspector = page.locator('aside', { hasText: 'Task inspector' });
    await expect(inspector.getByText('Owners and admins decide.')).toBeVisible();
    await expect(inspector.getByRole('button', { name: 'Approve' })).toBeDisabled();
    await expect(inspector.getByRole('button', { name: 'Reject' })).toBeDisabled();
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

    await expect(page.getByText('Nothing needs you yet')).toBeVisible();

    await chooseFromAccountMenu(page, 'Italiano');

    await expect(page.getByText('Per ora nessun Task ti aspetta')).toBeVisible();
  });
});
