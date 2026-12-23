import { seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

/** The inspector starts on the Task that has waited longest: the busy fixture lists it third. */
const OLDEST_WAITING_ID = 'task-0003';
const SECOND_WAITING_ID = 'task-0002';
const AFTER_OLDEST_ID = 'task-0004';

test.describe('Inbox', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthSession(page, true);
  });

  test('keeps at least 12 Task rows in view at 1440×900', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const rows = page.getByRole('table', { name: 'All Tasks' }).getByRole('row');
    await expect(rows.nth(12)).toBeVisible();
    const visible = await rows.evaluateAll(
      (elements) =>
        elements.filter((row) => {
          const box = row.getBoundingClientRect();
          return row.querySelector('td') && box.top >= 0 && box.bottom <= window.innerHeight;
        }).length,
    );
    expect(visible).toBeGreaterThanOrEqual(12);
  });

  test('lists the three waiting Tasks above the table', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const strip = page.getByRole('region', { name: 'needs you' });
    await expect(strip.getByRole('listitem')).toHaveCount(3);
    await expect(strip).toContainText('3 Tasks');
  });

  test('selects a waiting Task in the inspector from Review', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const inspector = page.locator('aside', { hasText: 'Task inspector' });
    await expect(inspector.getByText(OLDEST_WAITING_ID, { exact: true })).toBeVisible();

    await page.getByRole('button', { name: `Review ${SECOND_WAITING_ID}` }).click();

    await expect(inspector.getByText(SECOND_WAITING_ID, { exact: true })).toBeVisible();
  });

  test('leaves the selection alone while the reader types in the comment field', async ({
    page,
    goto,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const inspector = page.locator('aside', { hasText: 'Task inspector' });
    const comment = inspector.getByRole('textbox');
    await comment.click();
    await page.keyboard.type('jk/ ok');

    await expect(comment).toHaveValue('jk/ ok');
    await expect(inspector.getByText(OLDEST_WAITING_ID, { exact: true })).toBeVisible();
  });

  test('moves the selection with j and focuses the filter with /', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const inspector = page.locator('aside', { hasText: 'Task inspector' });
    await expect(inspector.getByText(OLDEST_WAITING_ID, { exact: true })).toBeVisible();

    await page.locator('body').press('j');
    await expect(inspector.getByText(AFTER_OLDEST_ID, { exact: true })).toBeVisible();

    await page.locator('body').press('/');
    await expect(page.getByRole('searchbox', { name: 'Filter rows' })).toBeFocused();
  });

  test('shows one line per Task on a phone', async ({ page, goto }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
    await expect(page.getByRole('table', { name: 'All Tasks' })).toBeHidden();

    const running = page.getByRole('list', { name: 'All Tasks' }).getByRole('listitem').filter({
      hasText: 'running',
    });
    const line = running.first();
    await expect(line).toBeVisible();
    expect((await line.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  });

  test('gives the New task dialog a 44 px close button on a phone', async ({ page, goto }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: 'New task' }).click();

    const close = page.getByRole('dialog').getByRole('button', { name: 'Close' });
    await expect(close).toBeVisible();
    const box = await close.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });

  test('opens the inspector as a sheet on a phone, with 44 px decisions', async ({
    page,
    goto,
  }) => {
    // The sheet scales in; a measurement taken mid transition reads a fraction short.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const inspector = page.locator('aside', { hasText: 'Task inspector' });
    await expect(inspector).toBeHidden();

    await page.getByRole('button', { name: `Review ${SECOND_WAITING_ID}` }).click();

    await expect(inspector).toBeVisible();
    for (const name of ['Approve', 'Reject']) {
      const control = inspector.getByRole('button', { name });
      await expect(control).toBeVisible();
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }

    await page.getByRole('button', { name: 'Close the inspector' }).click();
    await expect(inspector).toBeHidden();
  });

  test('makes the phone sheet a modal dialog that keeps focus and the keys', async ({
    page,
    goto,
  }) => {
    // The sheet scales in; a measurement taken mid transition reads a fraction short.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDashboard(page, 'busy');
    await goto('/', { waitUntil: 'networkidle' });

    const review = page.getByRole('button', { name: `Review ${SECOND_WAITING_ID}` });
    await review.focus();
    await review.press('Enter');

    const sheet = page.getByRole('dialog', { name: 'Task inspector' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute('aria-modal', 'true');
    // One accessible "Task inspector": the dialog title, not the heading inside it.
    await expect(sheet.getByRole('heading', { name: 'Task inspector' })).toHaveCount(1);
    await expect(sheet.getByRole('button', { name: 'Close the inspector' })).toBeFocused();

    // `j` would step the selection behind the sheet; it must stand down.
    await page.keyboard.press('j');
    await expect(sheet.getByText(SECOND_WAITING_ID, { exact: true })).toBeVisible();

    // The app shortcuts stand down behind the sheet: `g a` stays on the page, `?` opens nothing.
    await page.keyboard.press('g');
    await page.keyboard.press('a');
    expect(new URL(page.url()).pathname).toBe('/');
    await page.keyboard.press('Shift+/');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(sheet).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(review).toBeFocused();
  });
});
