import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { seedDashboard } from './fixtures/dashboard.js';
import { expect, test } from './test-utils.js';

/**
 * The Task page screenshot of the marketing site, written to
 * `apps/marketing/public/images/task-page-{light,dark}.png`.
 *
 * Runs only when `MARKETING_SHOT=1`. It shows the real page with the invented data of the `busy`
 * Dashboard, on the server with Organizations on, as a Dashboard with a connected repository is.
 * Build the Dashboard first, then run from `apps/web`:
 *
 *   MARKETING_SHOT=1 aube exec playwright test --project=organizations test/e2e/marketing-shot.spec.ts
 *
 * Each file must stay at 300 kB or less.
 */
const images = path.resolve(import.meta.dirname, '../../../marketing/public/images');

/** The person in the sidebar. The shared account is named with a word the glossary bans. */
const MEMBER = {
  name: 'Sam Rivera',
  email: 'sam.rivera@acme.example',
  password: 'e2e-test-password-not-a-secret',
};

test.use({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 2, timezoneId: 'UTC' });

/**
 * A live stream that stays open. A mocked response ends after its body, so the real one reports a
 * lost connection and the page says that it is stale.
 */
function openStream(): void {
  // Inline, because the init script carries only the body of this function into the page.
  Object.defineProperty(window, 'EventSource', {
    value: function () {
      const stream = Object.assign(new EventTarget(), { close: () => undefined });
      setTimeout(() => stream.dispatchEvent(new Event('open')));
      return stream;
    },
  });
}

test.describe('Marketing screenshot', () => {
  test.skip(process.env.MARKETING_SHOT !== '1', 'Set MARKETING_SHOT=1 to write the screenshot');

  for (const scheme of ['light', 'dark'] as const) {
    test(`captures the Task page in ${scheme}`, async ({ page, goto }) => {
      const api = page.context().request;
      const signUp = await api.post('/api/auth/sign-up/email', {
        data: MEMBER,
        failOnStatusCode: false,
      });
      // The second scheme finds the account of the first on the same in-memory server.
      if (!signUp.ok()) await api.post('/api/auth/sign-in/email', { data: MEMBER });

      await seedDashboard(page, 'busy');
      await page.addInitScript(openStream);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await goto('/tasks/task-0002', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: 'Task log' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Approve' })).toBeEnabled();
      await expect(page.getByText('Live', { exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('body')).not.toContainText('Operator');

      await mkdir(images, { recursive: true });
      await page.screenshot({ path: path.join(images, `task-page-${scheme}.png`) });
    });
  }
});
