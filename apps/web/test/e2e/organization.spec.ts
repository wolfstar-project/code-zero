import { seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

test.describe('Organization section on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('keeps four tabs inside the page and each one reachable', async ({
    page,
    context,
    goto,
    baseURL,
  }) => {
    await mockAuthSession(page, true);
    await seedDashboard(page, 'busy');
    // Italian has the longest labels. The cookie follows the sign-up, which refuses one without
    // an `Origin` header.
    await context.addCookies([{ name: 'code-zero-locale', value: 'it', url: baseURL ?? '' }]);
    await goto('/organization/general', { waitUntil: 'networkidle' });

    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(4);

    // How far each scroll box runs past its own size: the page, the content column, and the
    // box around the tabs, which must not scroll up and down.
    const overflow = await page.getByRole('tablist').evaluate((list) => {
      const main = list.closest('main');
      const box = list.parentElement?.parentElement;
      const root = document.documentElement;
      return {
        // A reserved scrollbar gutter makes this negative when nothing overflows.
        page: Math.max(0, root.scrollWidth - root.clientWidth),
        content: main ? main.scrollWidth - main.clientWidth : Number.NaN,
        tabsVertical: box ? box.scrollHeight - box.clientHeight : Number.NaN,
      };
    });
    expect(overflow).toEqual({ page: 0, content: 0, tabsVertical: 0 });

    for (const tab of await tabs.all()) {
      await tab.scrollIntoViewIfNeeded();
      await expect(tab).toBeInViewport({ ratio: 1 });
    }
  });
});
