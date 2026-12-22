import { seededTasks, seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

const LOGIN_URL = /\/login/;
const RUNNING_URL = /state=running/;
const TASK_2_URL = /\/tasks\/task-0002$/;
const TASKS_URL = /\/tasks$/;
const TARGET_HEIGHT = 44;
/** A phone row is one line: padding and one line of text, never two. */
const MAX_PHONE_ROW_HEIGHT = 56;

/** Rome is UTC+1 in December, so a local day is not a UTC day and the conversion shows. */
test.use({ timezoneId: 'Europe/Rome' });

/** The `tasks.list` calls a test made, in order. */
function listRecorder(respond: (input: Record<string, unknown>) => unknown) {
  const calls: Record<string, unknown>[] = [];
  return {
    calls,
    answer: (input: unknown): unknown => {
      const call = typeof input === 'object' && input !== null ? { ...input } : {};
      calls.push(call);
      return respond(call);
    },
  };
}

test.describe('Tasks page', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthSession(page, true);
  });

  test('sends the filters of the URL to tasks.list', async ({ page, goto }) => {
    const list = listRecorder(() => ({ tasks: [], nextCursor: null }));
    await seedDashboard(page, 'busy', { 'tasks.list': list.answer });
    await goto(
      '/tasks?repository=Acme%2FWeb&state=needs-human&state=failed&mode=fix&mode=autonomous&from=2026-12-01&to=2026-12-03',
      { waitUntil: 'networkidle' },
    );

    expect(list.calls.at(-1)).toEqual({
      repository: 'Acme/Web',
      status: ['needs-human', 'failed'],
      mode: ['fix', 'autonomous'],
      createdFrom: '2026-11-30T23:00:00.000Z',
      createdTo: '2026-12-03T22:59:59.999Z',
      limit: 50,
    });
    await expect(page.getByLabel('Repository', { exact: true })).toHaveValue('Acme/Web');
    await expect(page.getByRole('checkbox', { name: 'needs you' })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'autonomous' })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'observe' })).not.toBeChecked();
    await expect(page.getByLabel('From', { exact: true })).toHaveValue('2026-12-01');
    await expect(page.getByText('No Tasks match')).toBeVisible();
  });

  test('puts a filter the reader sets in the URL and in the request', async ({ page, goto }) => {
    const list = listRecorder(() => ({ tasks: seededTasks().slice(0, 3), nextCursor: null }));
    await seedDashboard(page, 'busy', { 'tasks.list': list.answer });
    await goto('/tasks', { waitUntil: 'networkidle' });

    await page.getByRole('checkbox', { name: 'failed' }).click();
    await page.getByRole('checkbox', { name: 'suggest' }).click();
    await page.getByLabel('Repository', { exact: true }).fill(' Acme/Web ');

    await expect.poll(() => new URL(page.url()).searchParams.get('repository')).toBe('Acme/Web');
    expect(new URL(page.url()).searchParams.getAll('state')).toEqual(['failed']);
    expect(new URL(page.url()).searchParams.getAll('mode')).toEqual(['suggest']);
    await expect
      .poll(() => list.calls.at(-1))
      .toMatchObject({
        repository: 'Acme/Web',
        status: ['failed'],
        mode: ['suggest'],
      });
  });

  test('reads the next page with the cursor and goes back to the first', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const tasks = seededTasks();
    const cursor = `${tasks[2]?.createdAt}|${tasks[2]?.id}`;
    const list = listRecorder((input) =>
      input.cursor === undefined
        ? { tasks: tasks.slice(0, 3), nextCursor: cursor }
        : { tasks: tasks.slice(3, 5), nextCursor: null },
    );
    await seedDashboard(page, 'busy', { 'tasks.list': list.answer });
    await goto('/tasks', { waitUntil: 'networkidle' });

    const rows = page.getByRole('table', { name: 'Tasks' }).getByRole('row');
    await expect(rows).toHaveCount(4);
    await expect(page.getByRole('link', { name: 'First page' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Next page' }).click();

    await expect(rows).toHaveCount(3);
    expect(list.calls.at(-1)).toMatchObject({ cursor });
    expect(new URL(page.url()).searchParams.get('after')).toBe(cursor);
    await expect(page.getByRole('link', { name: 'Next page' })).toHaveCount(0);

    await page.getByRole('link', { name: 'First page' }).click();

    await expect(rows).toHaveCount(4);
    expect(new URL(page.url()).searchParams.has('after')).toBe(false);
    expect(list.calls.at(-1)).not.toHaveProperty('cursor');
  });

  test('starts at the first page when a filter changes', async ({ page, goto }) => {
    const list = listRecorder(() => ({ tasks: seededTasks().slice(0, 3), nextCursor: null }));
    await seedDashboard(page, 'busy', { 'tasks.list': list.answer });
    await goto('/tasks?after=2026-12-01T10%3A00%3A00.000Z%7Ctask-0009', {
      waitUntil: 'networkidle',
    });
    expect(list.calls.at(-1)).toHaveProperty('cursor', '2026-12-01T10:00:00.000Z|task-0009');

    await page.getByRole('checkbox', { name: 'running' }).click();

    await expect(page).toHaveURL(RUNNING_URL);
    expect(new URL(page.url()).searchParams.has('after')).toBe(false);
    await expect.poll(() => list.calls.at(-1)).not.toHaveProperty('cursor');
  });

  test('opens a Task from its row', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/tasks', { waitUntil: 'networkidle' });

    await page.getByRole('table', { name: 'Tasks' }).getByText('task-0002').click();

    await expect(page).toHaveURL(TASK_2_URL);
  });

  test('shows one line per Task on a phone', async ({ page, goto }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto('/tasks', { waitUntil: 'networkidle' });

    const rows = page.getByRole('list', { name: 'Tasks' }).getByRole('listitem');
    await expect(rows).toHaveCount(23);
    const heights = await rows.evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().height),
    );
    for (const height of heights) {
      expect(height).toBeGreaterThanOrEqual(TARGET_HEIGHT);
      expect(height).toBeLessThanOrEqual(MAX_PHONE_ROW_HEIGHT);
    }
    await expect(page.getByRole('table')).toBeHidden();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('sends no dates for a range that ends before it starts', async ({ page, goto }) => {
    const list = listRecorder(() => ({ tasks: [], nextCursor: null }));
    await seedDashboard(page, 'busy', { 'tasks.list': list.answer });
    await goto('/tasks?from=2026-12-05&to=2026-12-01&state=failed', { waitUntil: 'networkidle' });

    expect(list.calls.at(-1)).toEqual({ status: ['failed'], limit: 50 });
  });

  test('moves the end date when the start date passes it', async ({ page, goto }) => {
    await seedDashboard(page, 'busy');
    await goto('/tasks?from=2026-12-01&to=2026-12-03', { waitUntil: 'networkidle' });

    await page.getByLabel('From', { exact: true }).fill('2026-12-09');

    await expect(page.getByLabel('To', { exact: true })).toHaveValue('2026-12-09');
    await expect.poll(() => new URL(page.url()).searchParams.get('to')).toBe('2026-12-09');
  });

  test('shows the empty state when no Task is recorded', async ({ page, goto }) => {
    await seedDashboard(page, 'empty');
    await goto('/tasks', { waitUntil: 'networkidle' });

    await expect(page.getByText('No tasks recorded')).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  });

  test('opens the Tasks page with g then t', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    await page.locator('body').press('g');
    await page.locator('body').press('t');

    await expect(page).toHaveURL(TASKS_URL);
  });

  test('sends a guest from /tasks to the sign-in page', async ({ page, goto }) => {
    await mockAuthSession(page, false);
    await goto('/tasks', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(LOGIN_URL);
  });

  test('links the Inbox table to the Tasks page', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    await page.getByRole('link', { name: 'All Tasks' }).click();

    await expect(page).toHaveURL(TASKS_URL);
  });
});
