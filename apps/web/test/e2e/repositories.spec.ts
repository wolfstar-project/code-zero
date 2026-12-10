import type { Page } from '@playwright/test';

import { seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

const LOGIN_URL = /\/login/;
const REPOSITORIES_URL = /\/repositories$/;
const TARGET_HEIGHT = 44;
/** A phone row is one line: padding and one line of text, never two. */
const MAX_PHONE_ROW_HEIGHT = 56;
const API_ROW = /acme\/api/;
const DOCS_ROW = /northwind\/docs/;
const TASK_LINK = /^\/tasks\/task-/;
const MODE_OF = /Mode of/;
const REMOVE = /Remove/;
const SITE_REPOSITORY = /acme\/site/;
const MANAGER_NOTE = 'Only an owner or admin can change a Mode';

/** The bodies of every call to one procedure that the page sent, in order. */
function recordCalls(page: Page, procedure: string): unknown[] {
  const calls: unknown[] = [];
  page.on('request', (request) => {
    if (!request.url().endsWith(`/rpc/${procedure.split('.').join('/')}`)) return;
    try {
      const body: unknown = request.postDataJSON();
      calls.push(typeof body === 'object' && body !== null && 'json' in body ? body.json : body);
    } catch {
      calls.push(undefined);
    }
  });
  return calls;
}

test.describe('Repositories page', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthSession(page, true);
  });

  test('lists the chosen repositories with their Mode, last Task and Installation', async ({
    page,
    goto,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/repositories', { waitUntil: 'networkidle' });

    const table = page.getByRole('table', { name: 'Chosen repositories' });
    await expect(table.getByRole('row')).toHaveCount(5);
    const api = table.getByRole('row', { name: API_ROW });
    await expect(api.getByRole('combobox', { name: 'Mode of acme/api' })).toHaveText('observe');
    await expect(api.getByRole('link')).toHaveAttribute('href', TASK_LINK);
    await expect(api).toContainText('Active');
    // The Installation of northwind is suspended in the seed.
    await expect(table.getByRole('row', { name: DOCS_ROW })).toContainText('Suspended');
    // The sidebar count comes from the same list.
    await expect(page.getByRole('navigation', { name: 'Primary' })).toContainText('4');
  });

  test('changes a Mode through organizationRepositories.setMode', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    const calls = recordCalls(page, 'organizationRepositories.setMode');
    await goto('/repositories', { waitUntil: 'networkidle' });

    const table = page.getByRole('table', { name: 'Chosen repositories' });
    await table.getByRole('combobox', { name: 'Mode of acme/api' }).click();
    await page.getByRole('option', { name: 'suggest' }).click();

    await expect
      .poll(() => calls)
      .toEqual([{ organizationId: 'org-acme', id: 'repo-api', mode: 'suggest' }]);
    await expect(table.getByRole('combobox', { name: 'Mode of acme/api' })).toHaveText('suggest');
    await expect(page.getByText('acme/api is now in suggest Mode.')).toBeVisible();
  });

  test('asks before it removes a repository', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    const calls = recordCalls(page, 'organizationRepositories.remove');
    await goto('/repositories', { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: 'Remove acme/billing' }).click();
    const dialog = page.getByRole('dialog', { name: 'Remove acme/billing?' });
    await expect(dialog).toBeVisible();
    expect(calls).toEqual([]);
    await dialog.getByRole('button', { name: 'Remove' }).click();

    await expect.poll(() => calls).toEqual([{ organizationId: 'org-acme', id: 'repo-billing' }]);
    const table = page.getByRole('table', { name: 'Chosen repositories' });
    await expect(table.getByRole('row')).toHaveCount(4);
    await expect(table).not.toContainText('acme/billing');
  });

  test('chooses repositories in observe Mode', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    const calls = recordCalls(page, 'organizationRepositories.select');
    await goto('/repositories', { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: 'Choose repositories' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose repositories' });
    // What is chosen already is ticked and cannot be ticked again.
    await expect(dialog.getByRole('checkbox', { name: API_ROW })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
    await dialog.getByRole('checkbox', { name: SITE_REPOSITORY }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect
      .poll(() => calls)
      .toEqual([
        {
          organizationId: 'org-acme',
          installationId: 'inst-acme',
          repositories: [{ externalId: '4', mode: 'observe' }],
        },
      ]);
    await expect(page.getByText('1 repository added.')).toBeVisible();
  });

  test('disables the controls for a Member, says why, and never reads the Installation', async ({
    page,
    goto,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'member');
    const visible = recordCalls(page, 'installations.repositories');
    await goto('/repositories', { waitUntil: 'networkidle' });

    const reason = page.getByText(MANAGER_NOTE);
    await expect(reason).toBeVisible();
    const choose = page.getByRole('button', { name: 'Choose repositories' });
    await expect(choose).toBeDisabled();
    await expect(choose).toHaveAccessibleDescription(new RegExp(MANAGER_NOTE));
    const table = page.getByRole('table', { name: 'Chosen repositories' });
    await expect(table.getByRole('combobox', { name: 'Mode of acme/api' })).toBeDisabled();
    await expect(table.getByRole('button', { name: 'Remove acme/api' })).toBeDisabled();
    await expect(
      table.getByRole('button', { name: 'Remove acme/api' }),
    ).toHaveAccessibleDescription(new RegExp(MANAGER_NOTE));
    expect(visible).toEqual([]);
  });

  test('points an Organization with no chosen repository at the checklist', async ({
    page,
    goto,
  }) => {
    await seedDashboard(page, 'empty');
    await goto('/repositories', { waitUntil: 'networkidle' });

    await expect(page.getByText('No repository chosen yet')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the checklist' })).toHaveAttribute(
      'href',
      '/',
    );
    await expect(page.getByRole('table')).toHaveCount(0);
  });

  test('opens with g then r', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    await page.locator('body').press('g');
    await page.locator('body').press('r');

    await expect(page).toHaveURL(REPOSITORIES_URL);
  });

  test('shows one line per repository on a phone, with 44 px controls', async ({ page, goto }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto('/repositories', { waitUntil: 'networkidle' });

    const rows = page.getByRole('list', { name: 'Chosen repositories' }).getByRole('listitem');
    await expect(rows).toHaveCount(4);
    const heights = await rows.evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().height),
    );
    for (const height of heights) {
      expect(height).toBeGreaterThanOrEqual(TARGET_HEIGHT);
      expect(height).toBeLessThanOrEqual(MAX_PHONE_ROW_HEIGHT);
    }
    const mode = await rows.first().getByRole('combobox', { name: MODE_OF }).boundingBox();
    expect(mode?.height).toBeGreaterThanOrEqual(TARGET_HEIGHT);
    const remove = await rows.first().getByRole('button', { name: REMOVE }).boundingBox();
    expect(remove?.height).toBeGreaterThanOrEqual(TARGET_HEIGHT);
    expect(remove?.width).toBeGreaterThanOrEqual(TARGET_HEIGHT);
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(fits).toBe(true);
  });

  test('sends a guest from /repositories to the sign-in page', async ({ page, goto }) => {
    await mockAuthSession(page, false);
    await goto('/repositories', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(LOGIN_URL);
  });
});
