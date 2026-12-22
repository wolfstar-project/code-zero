import type { Page } from '@playwright/test';

import { seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

const PAGES = [
  '/',
  '/audit',
  '/organization/general',
  '/organization/members',
  '/organization/deployment',
  '/organizations',
  '/settings',
  '/settings/profile',
];

const LOGIN_URL = /\/login/;
const PROFILE_URL = /\/settings\/profile$/;
const SESSIONS_URL = /\/settings\/sessions$/;
const DEPLOYMENT_URL = /\/organization\/deployment$/;
const HOME_URL = /\/$/;
const AUDIT_URL = /\/audit$/;
const REPOSITORIES_URL = /\/repositories$/;
const TASKS_URL = /\/tasks$/;
const OVERVIEW_ANSWER = {
  tasks: [],
  active: 0,
  queued: 0,
  awaitingApproval: 0,
  totalTokens: 0,
  costUsd: 0,
};

/**
 * Answers `settings.get` as it does for an administrator. The e2e account is not one, so the real
 * server refuses it and the Deployment tab stays hidden.
 */
async function answerSettings(page: Page): Promise<void> {
  await page.route('**/rpc/settings/get', (route) =>
    route.fulfill({
      json: {
        json: {
          edition: 'cloud',
          services: [],
          plan: null,
          organization: null,
          bounds: {
            maxConcurrentTasks: { minimum: 1, maximum: 64 },
            commandTimeoutMinutes: { minimum: 1, maximum: 1440 },
          },
        },
      },
    }),
  );
}

test.describe('Shell routes', () => {
  for (const path of PAGES) {
    test(`sends a guest from ${path} to the sign-in page`, async ({ page, goto }) => {
      await mockAuthSession(page, false);
      await goto(path, { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(LOGIN_URL);
    });
  }

  test('sends /organization to its first section and /settings to the profile', async ({
    page,
    goto,
  }) => {
    await mockAuthSession(page, true);
    await goto('/organization', { waitUntil: 'networkidle' });
    // The e2e deployment has Organizations off, so the section holds Deployment alone.
    await expect(page).toHaveURL(DEPLOYMENT_URL);

    await goto('/settings', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(PROFILE_URL);
  });

  test('offers Deployment alone when Organizations are off', async ({ page, goto }) => {
    await mockAuthSession(page, true);
    await answerSettings(page);
    await goto('/organization/deployment', { waitUntil: 'networkidle' });

    await expect(page.getByRole('tab')).toHaveCount(1);
    await expect(page.getByRole('tab', { name: 'Deployment' })).toBeVisible();

    await goto('/organization/members', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(DEPLOYMENT_URL);
  });

  test('offers no Deployment tab to a reader the server refuses', async ({ page, goto }) => {
    await mockAuthSession(page, true);
    await goto('/organization/deployment', { waitUntil: 'networkidle' });

    // The refusal first: a tab count of zero also holds while the read is still pending.
    await expect(
      page.getByText('Managing the deployment settings requires the admin role.'),
    ).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
  });

  test('reads the deployment settings once on the Deployment page', async ({ page, goto }) => {
    await mockAuthSession(page, true);
    await answerSettings(page);
    let reads = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/rpc/settings/get')) reads += 1;
    });
    await goto('/organization/deployment', { waitUntil: 'networkidle' });
    await expect(page.getByRole('tab', { name: 'Deployment' })).toBeVisible();

    expect(reads).toBe(1);
  });

  test('serves no Billing page on a production build', async ({ page, goto }) => {
    await mockAuthSession(page, true);
    const response = await goto('/organization/billing', { waitUntil: 'networkidle' });

    expect(response?.status()).toBe(404);
  });

  test('links the Organization section from the sidebar foot', async ({ page, goto }) => {
    await mockAuthSession(page, true);
    await goto('/', { waitUntil: 'networkidle' });

    const link = page.getByRole('link', { name: 'Organization' });
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(DEPLOYMENT_URL);
  });

  test.describe('user settings', () => {
    test.beforeEach(async ({ page }) => {
      await mockAuthSession(page, true);
    });

    test('opens over the page with g then s, and Esc returns to it', async ({ page, goto }) => {
      await goto('/audit', { waitUntil: 'networkidle' });

      await page.keyboard.press('g');
      await page.keyboard.press('s');
      await expect(page).toHaveURL(PROFILE_URL);
      await expect(page.getByRole('dialog', { name: 'User settings' })).toBeVisible();

      await page.getByRole('tab', { name: 'Sessions' }).click();
      await expect(page).toHaveURL(SESSIONS_URL);
      await expect(page.getByText('This session')).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(page).toHaveURL(AUDIT_URL);
    });

    test('answers an unknown section with a 404', async ({ page }) => {
      const response = await page.goto('/settings/billing');
      expect(response?.status()).toBe(404);
    });
  });

  test.describe('keyboard', () => {
    test.beforeEach(async ({ page }) => {
      await mockAuthSession(page, true);
    });

    test('opens Inbox with g then i and Audit log with g then l', async ({ page, goto }) => {
      await goto('/organization/deployment', { waitUntil: 'networkidle' });

      await page.keyboard.press('g');
      await page.keyboard.press('i');
      await expect(page).toHaveURL(HOME_URL);

      await page.keyboard.press('g');
      await page.keyboard.press('l');
      await expect(page).toHaveURL(AUDIT_URL);

      await page.keyboard.press('g');
      await page.keyboard.press('o');
      await expect(page).toHaveURL(DEPLOYMENT_URL);
    });

    // `g r` ends in `r`, which the Inbox and the Audit log bind alone as "refresh". The second key
    // of a chord must not also run that binding on the page the reader is leaving.
    test('does not refresh the Audit log when g then r leaves it', async ({ page, goto }) => {
      let reads = 0;
      await seedDashboard(page, 'busy', {
        'audit.list': () => {
          reads += 1;
          return { events: [], nextCursor: null };
        },
      });
      await goto('/audit', { waitUntil: 'networkidle' });
      const before = reads;

      await page.keyboard.press('g');
      await page.keyboard.press('r');
      await expect(page).toHaveURL(REPOSITORIES_URL);
      await page.waitForLoadState('networkidle');

      expect(reads).toBe(before);
    });

    test('does not refresh the Inbox when g then r leaves it', async ({ page, goto }) => {
      let reads = 0;
      await seedDashboard(page, 'busy', {
        'dashboard.overview': () => {
          reads += 1;
          return OVERVIEW_ANSWER;
        },
      });
      await goto('/', { waitUntil: 'networkidle' });

      /** The overview reads one chord causes, counted until the new page has settled. */
      async function readsOf(second: string, expected: RegExp): Promise<number> {
        const before = reads;
        await page.keyboard.press('g');
        await page.keyboard.press(second);
        await expect(page).toHaveURL(expected);
        await page.waitForLoadState('networkidle');
        return reads - before;
      }

      // Tasks and Repositories each read the overview once when they open. The control chord
      // shares that read and has no `r`, so any read beyond it is the Inbox refreshing.
      const control = await readsOf('t', TASKS_URL);
      await page.keyboard.press('g');
      await page.keyboard.press('i');
      await expect(page).toHaveURL(HOME_URL);
      await page.waitForLoadState('networkidle');

      expect(await readsOf('r', REPOSITORIES_URL)).toBe(control);
    });
  });

  test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('opens the drawer and reaches every entry', async ({ page, goto }) => {
      await mockAuthSession(page, true);
      await seedDashboard(page, 'busy');
      await goto('/', { waitUntil: 'networkidle' });

      const sidebar = page.locator('#app-sidebar');
      await expect(sidebar).toBeHidden();
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await expect(sidebar).toBeVisible();

      const entries = sidebar.getByRole('navigation').getByRole('link');
      const count = await entries.count();
      expect(count).toBeGreaterThanOrEqual(2);
      for (let index = 0; index < count; index += 1) {
        const box = await entries.nth(index).boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      await sidebar.getByRole('link', { name: 'Audit log' }).click();
      await expect(page).toHaveURL(AUDIT_URL);
      await expect(sidebar).toBeHidden();
    });

    test('gives the Organization tabs a 44 px touch target', async ({ page, goto }) => {
      await mockAuthSession(page, true);
      await answerSettings(page);
      await goto('/organization/deployment', { waitUntil: 'networkidle' });

      const tab = page.getByRole('tab', { name: 'Deployment' });
      const box = await tab.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    });

    test('gives the user settings close button, inputs and selects a 44 px target', async ({
      page,
      goto,
    }) => {
      await mockAuthSession(page, true);
      // The overlay scales in; a box measured mid-animation is a fraction short.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await goto('/settings/security', { waitUntil: 'networkidle' });

      const close = await page.getByRole('button', { name: 'Close' }).boundingBox();
      expect(close?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(close?.width ?? 0).toBeGreaterThanOrEqual(44);
      const input = await page.getByLabel('Current password').boundingBox();
      expect(input?.height ?? 0).toBeGreaterThanOrEqual(44);

      await page.getByRole('tab', { name: 'Preferences' }).click();
      const select = await page.getByRole('combobox').first().boundingBox();
      expect(select?.height ?? 0).toBeGreaterThanOrEqual(44);
    });
  });
});
