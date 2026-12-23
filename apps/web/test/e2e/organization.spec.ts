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

test.describe('Organization Members and General', () => {
  test('reads the Organization list once on a page load', async ({ page, goto }) => {
    await mockAuthSession(page, true);
    await seedDashboard(page, 'busy');
    let reads = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/auth/organization/list')) reads += 1;
    });

    await goto('/organization/general', { waitUntil: 'networkidle' });

    await expect(page.getByLabel('Slug')).toHaveValue('acme');
    expect(reads).toBe(1);
  });

  for (const section of ['general', 'members']) {
    test(`lines up the tabs with the ${section} content on a wide screen`, async ({
      page,
      goto,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await mockAuthSession(page, true);
      await seedDashboard(page, 'busy');
      await goto(`/organization/${section}`, { waitUntil: 'networkidle' });

      const content =
        section === 'general'
          ? page.getByLabel('Name')
          : page.getByRole('heading', { name: 'Members' });
      const tablist = page.getByRole('tablist');
      // Fails with a page snapshot when the content never renders, instead of at the test timeout.
      await expect(content).toBeVisible();
      await expect(tablist).toBeVisible();
      const tabs = await tablist.boundingBox();
      const box = await content.boundingBox();
      expect(box?.x).toBe(tabs?.x);
    });
  }

  test('keeps the Members on a phone inside the page with 44 px controls', async ({
    page,
    goto,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockAuthSession(page, true);
    await seedDashboard(page, 'busy', {}, [
      { id: 'member-lin', role: 'member', name: 'Lin Zhang', email: 'lin.zhang@northwind.example' },
    ]);
    await goto('/organization/members', { waitUntil: 'networkidle' });

    const list = page.getByRole('list', { name: 'Members' });
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(page.getByRole('table', { name: 'Members' })).toBeHidden();
    const overflow = await list.evaluate((element) => {
      const main = element.closest('main');
      return main ? main.scrollWidth - main.clientWidth : Number.NaN;
    });
    expect(overflow).toBe(0);
    for (const control of [
      list.getByRole('combobox', { name: 'Role of Lin Zhang' }),
      list.getByRole('button', { name: 'Remove Lin Zhang' }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('Organization Installations', () => {
  test('keeps an opened list on a phone inside the page with 44 px controls', async ({
    page,
    goto,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockAuthSession(page, true);
    await seedDashboard(page, 'busy');
    await goto('/organization/installations', { waitUntil: 'networkidle' });

    const list = page.getByRole('list', { name: 'Installations' });
    const row = list.getByRole('listitem').filter({ hasText: 'acme' }).first();
    await row.getByRole('button', { name: 'Show repositories' }).click();
    await expect(row.getByText('acme/legacy')).toBeVisible();

    const overflow = await list.evaluate((element) => {
      const main = element.closest('main');
      return main ? main.scrollWidth - main.clientWidth : Number.NaN;
    });
    expect(overflow).toBe(0);
    for (const control of [
      page.getByRole('button', { name: 'Install the GitHub App' }),
      row.getByRole('button', { name: '5 repositories' }),
      row.getByRole('button', { name: 'Choose repositories' }),
    ]) {
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  });
});
