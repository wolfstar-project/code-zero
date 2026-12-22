import { seededAuditEvents, seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

const TARGET_HEIGHT = 44;
/** A phone row is one line: padding and one line of text, never two. */
const MAX_PHONE_ROW_HEIGHT = 56;
const ACTION_URL = /action=task\.create/;

/** The `audit.list` calls a test made, in order, answered like the server does. */
function listRecorder() {
  const calls: Record<string, unknown>[] = [];
  return {
    calls,
    answer: (input: unknown): unknown => {
      const call = typeof input === 'object' && input !== null ? { ...input } : {};
      calls.push(call);
      const { actor, action } = call as { actor?: string; action?: string };
      const events = seededAuditEvents().filter(
        (event) =>
          (actor === undefined || event.actor.id === actor) &&
          (action === undefined || event.action === action),
      );
      return { events, nextCursor: null };
    },
  };
}

test.describe('Audit log page', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthSession(page, true);
  });

  test('sends the filters of the URL to audit.list and shows them in the fields', async ({
    page,
    goto,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const list = listRecorder();
    await seedDashboard(page, 'busy', { 'audit.list': list.answer });
    await goto('/audit?actor=ci-token&action=task.create', { waitUntil: 'networkidle' });

    expect(list.calls.at(-1)).toEqual({ limit: 25, actor: 'ci-token', action: 'task.create' });
    await expect(page.getByLabel('Actor', { exact: true })).toHaveValue('ci-token');
    await expect(page.getByLabel('Action', { exact: true })).toHaveValue('task.create');
    const rows = page.getByRole('table', { name: 'Recorded actions' }).getByRole('row');
    // The header row and the two records of that actor with that action.
    await expect(rows).toHaveCount(3);
  });

  test('puts a filter the reader types in the URL and in the request', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const list = listRecorder();
    await seedDashboard(page, 'busy', { 'audit.list': list.answer });
    await goto('/audit', { waitUntil: 'networkidle' });
    expect(list.calls.at(-1)).toEqual({ limit: 25 });

    await page.getByLabel('Action', { exact: true }).fill(' task.create ');

    await expect(page).toHaveURL(ACTION_URL);
    await expect.poll(() => list.calls.at(-1)).toEqual({ limit: 25, action: 'task.create' });
    await expect(
      page.getByRole('table', { name: 'Recorded actions' }).getByRole('row'),
    ).toHaveCount(4);

    await page.getByRole('button', { name: 'Clear filters' }).click();

    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expect.poll(() => list.calls.at(-1)).toEqual({ limit: 25 });
    await expect(page.getByLabel('Action', { exact: true })).toHaveValue('');
  });

  test('says no action matches, instead of an empty log', async ({ page, goto }) => {
    await seedDashboard(page, 'busy', { 'audit.list': listRecorder().answer });
    await goto('/audit?actor=nobody', { waitUntil: 'networkidle' });

    await expect(page.getByText('No action matches these filters')).toBeVisible();
    await expect(page.getByText('No actions recorded yet')).toHaveCount(0);
  });

  test('keeps the forbidden state for a reader who is not an admin', async ({ page, goto }) => {
    await seedDashboard(page, 'member');
    await goto('/audit', { waitUntil: 'networkidle' });

    await expect(page.getByText('The audit log could not be read')).toBeVisible();
    await expect(page.getByText('requires the admin role')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });

  test('shows one line per record on a phone, with 44 px fields', async ({ page, goto }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto('/audit', { waitUntil: 'networkidle' });

    const rows = page.getByRole('list', { name: 'Recorded actions' }).getByRole('listitem');
    await expect(rows).toHaveCount(6);
    const heights = await rows.evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().height),
    );
    for (const height of heights) {
      expect(height).toBeGreaterThanOrEqual(TARGET_HEIGHT);
      expect(height).toBeLessThanOrEqual(MAX_PHONE_ROW_HEIGHT);
    }
    for (const name of ['Actor', 'Action']) {
      const box = await page.getByLabel(name, { exact: true }).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(TARGET_HEIGHT);
    }
    const page390 = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(page390).toBe(true);
  });
});
