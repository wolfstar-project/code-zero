import { rpcError, seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

/** Waits for a decision; its Checks fail and it proposes two files. */
const WAITING_WITH_FIX_ID = 'task-0002';
/** Waits for a decision; its Checks pass and it proposes one file. */
const WAITING_ID = 'task-0003';
/** Stored before plan 2A: no subject, no Mode, no Finding location, no Check kinds. */
const LEGACY_ID = 'task-0023';

const LOGIN_URL = /\/login/;
const TASK_URL = new RegExp(`/tasks/${WAITING_ID}$`);
const TARGET_HEIGHT = 44;
/** What a section shows when it has nothing to say. */
const PLACEHOLDER = /undefined|null|—/u;
const FINDING_TITLE = /Retry limit is too low/u;

test.describe('Task page', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthSession(page, true);
  });

  test('opens a Task from the inspector link', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    await page.getByRole('link', { name: 'Open Task page' }).click();

    await expect(page).toHaveURL(TASK_URL);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Flaky billing job');
    await expect(page.getByRole('heading', { name: 'Findings' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Proposed fix' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Checks' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Task log' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve' })).toBeEnabled();
  });

  test('sends a guest from /tasks/<id> to the sign-in page', async ({ page, goto }) => {
    await mockAuthSession(page, false);
    await goto(`/tasks/${WAITING_ID}`, { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(LOGIN_URL);
  });

  test('shows the not-found page for a Task the session cannot read', async ({ page, goto }) => {
    await seedDashboard(page, 'busy', { 'tasks.get': undefined });
    await goto('/tasks/cz_other_org', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });

  test('shows the not-found page for an id longer than 128 characters', async ({ page, goto }) => {
    await seedDashboard(page, 'busy');
    // `taskIdInput` refuses the id before any read: the control plane answers BAD_REQUEST.
    await page.route('**/rpc/tasks/get', (route) =>
      rpcError(route, 'BAD_REQUEST', 400, 'Input validation failed'),
    );
    await goto(`/tasks/${'a'.repeat(129)}`, { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });

  test('renders a legacy Task without empty sections', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto(`/tasks/${LEGACY_ID}`, { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'Findings' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Checks' })).toBeVisible();
    // No file changes and no decision to take: neither section shows.
    await expect(page.getByRole('heading', { name: 'Proposed fix' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    const text = await page.locator('main').innerText();
    expect(text).not.toMatch(PLACEHOLDER);
  });

  test('scrolls the diff to the hunk of a selected Finding', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 500 });
    await seedDashboard(page, 'busy');
    await goto(`/tasks/${WAITING_WITH_FIX_ID}`, { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: FINDING_TITLE }).first().click();

    const file = page.locator('[data-path="src/retry.ts"]');
    await expect(file).toBeInViewport();
  });

  test('keeps the last section clear of the decision bar', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 600 });
    await seedDashboard(page, 'busy');
    await goto(`/tasks/${WAITING_WITH_FIX_ID}`, { waitUntil: 'networkidle' });

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const bar = await page.getByRole('button', { name: 'Approve' }).evaluate((button) => {
      const root = button.closest('form')?.parentElement;
      return root?.getBoundingClientRect().top ?? 0;
    });
    const lastPanelBottom = await page
      .locator('main section')
      .evaluateAll((sections) =>
        Math.max(...sections.map((s) => s.getBoundingClientRect().bottom)),
      );
    expect(lastPanelBottom).toBeLessThanOrEqual(bar);
  });

  test('keeps the decision bar reachable on a phone', async ({ page, goto }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto(`/tasks/${WAITING_WITH_FIX_ID}`, { waitUntil: 'networkidle' });

    for (const name of ['Approve', 'Reject']) {
      const button = page.getByRole('button', { name });
      await expect(button).toBeInViewport();
      const box = await button.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(TARGET_HEIGHT);
    }
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
  });
});
