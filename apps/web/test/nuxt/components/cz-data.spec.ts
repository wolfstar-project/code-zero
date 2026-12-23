import { mountSuspended } from '@nuxt/test-utils/runtime';
import { createGenerator } from 'unocss';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, nextTick } from 'vue';

// Resolved through Nuxt's component registry, which the `@code-zero/ui/layer` extension fills with
// the `Cz` prefix. Importing the `.vue` files by path would pass even if the layer were not wired.
import { CzAvatar, CzCountBadge, CzDataTable, CzDiff, CzSkeleton, CzStateLabel } from '#components';

import unoConfig from '../../../uno.config';

const CITABLE = [
  { _tag: 'context', text: 'a', oldLine: 1, newLine: 1 },
  { _tag: 'removed', text: 'b', oldLine: 2 },
  { _tag: 'added', text: 'c', newLine: 2 },
] as const;

interface TaskRow {
  id: string;
  repository: string;
}

const COLUMNS = [
  { key: 'id', label: 'Task' },
  { key: 'repository', label: 'Repository' },
] as const;

const ROWS: readonly TaskRow[] = [
  { id: 'task-1', repository: 'acme/api' },
  { id: 'task-2', repository: 'acme/web' },
];

// `mountSuspended` cannot infer the table's `Row`, so its callbacks receive `unknown`. The rows are
// these fixtures, so finding the fixture narrows the type without a cast.
function asTask(row: unknown): TaskRow {
  const task = ROWS.find((candidate) => candidate === row);
  if (!task) throw new Error('The table passed a row that is not a fixture.');
  return task;
}

function taskKey(row: unknown): string {
  return asTask(row).id;
}

function press(element: Element, key: string): void {
  element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

describe('Cz data components', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it.each([
    ['queued', 'queued'],
    ['running', 'running'],
    ['completed', 'completed'],
    ['needs-human', 'needs you'],
    ['failed', 'failed'],
  ] as const)('shows the label of the %s state as text', async (state, label) => {
    const wrapper = await mountSuspended(CzStateLabel, { props: { state, label } });

    expect(wrapper.text()).toBe(label);
  });

  it('fills only the needs-human state with accent', async () => {
    const waiting = await mountSuspended(CzStateLabel, {
      props: { state: 'needs-human', label: 'needs you' },
    });
    expect(waiting.html()).toMatch(/bg-accent/);

    for (const state of ['queued', 'running', 'completed', 'failed'] as const) {
      const other = await mountSuspended(CzStateLabel, { props: { state, label: state } });
      expect(other.html()).not.toMatch(/accent/);
    }
  });

  it('moves focus to the next row on ArrowDown and activates it on Enter', async () => {
    const table = await mountSuspended(CzDataTable, {
      attachTo: document.body,
      props: { columns: COLUMNS, rows: ROWS, rowKey: taskKey, label: 'Tasks' },
    });

    const rows = table.findAll('tbody tr');
    expect(rows).toHaveLength(2);
    const [first, second] = rows.map((row) => row.element as HTMLElement);
    if (!first || !second) throw new Error('The table rows did not render.');

    // One row sits in the tab order, so Tab enters the table once.
    expect(rows.map((row) => row.attributes('tabindex'))).toEqual(['0', '-1']);

    first.focus();
    press(first, 'ArrowDown');
    await nextTick();

    expect(document.activeElement).toBe(second);
    expect(rows.map((row) => row.attributes('tabindex'))).toEqual(['-1', '0']);

    press(second, 'Enter');

    expect(table.emitted('activate')).toEqual([[ROWS[1]]]);
  });

  it('marks the bound row as the current one', async () => {
    const table = await mountSuspended(CzDataTable, {
      props: {
        columns: COLUMNS,
        rows: ROWS,
        rowKey: taskKey,
        label: 'Tasks',
        selected: 'task-2',
      },
    });

    const current = table.findAll('tbody tr').map((row) => row.attributes('aria-current'));
    expect(current).toEqual([undefined, 'true']);
  });

  it('renders one header cell per column and a cell slot per column key', async () => {
    const table = await mountSuspended(CzDataTable, {
      props: { columns: COLUMNS, rows: ROWS, rowKey: taskKey, label: 'Tasks' },
      slots: { repository: ({ row }: { row: unknown }) => h('code', asTask(row).repository) },
    });

    const headers = table.findAll('th');
    expect(headers.map((header) => header.text())).toEqual(['Task', 'Repository']);
    expect(headers.map((header) => header.attributes('scope'))).toEqual(['col', 'col']);
    expect(table.findAll('tbody code').map((cell) => cell.text())).toEqual([
      'acme/api',
      'acme/web',
    ]);
  });

  it('names the table with its label', async () => {
    const table = await mountSuspended(CzDataTable, {
      props: { columns: COLUMNS, rows: ROWS, rowKey: taskKey, label: 'Tasks' },
    });

    expect(table.attributes('aria-label')).toBe('Tasks');
  });

  it('activates a row on a click in a cell but not on a click on a control in it', async () => {
    const table = await mountSuspended(CzDataTable, {
      attachTo: document.body,
      props: { columns: COLUMNS, rows: ROWS, rowKey: taskKey, label: 'Tasks' },
      slots: {
        repository: ({ row }: { row: unknown }) =>
          h('button', { type: 'button' }, [h('span', asTask(row).repository)]),
      },
    });

    // The click lands on the button's inner text, so the guard must look past the target itself.
    await table.get('tbody button span').trigger('click');
    expect(table.emitted('activate')).toBeUndefined();

    await table.get('tbody td').trigger('click');
    expect(table.emitted('activate')).toEqual([[ROWS[0]]]);
  });

  it('renders the empty slot when there are no rows', async () => {
    const table = await mountSuspended(CzDataTable, {
      props: { columns: COLUMNS, rows: [], rowKey: taskKey, label: 'Tasks' },
      slots: { empty: () => 'No tasks yet.' },
    });

    expect(table.text()).toContain('No tasks yet.');
    expect(table.findAll('tbody tr[tabindex]')).toHaveLength(0);
  });

  it('marks added and removed lines with + and - as text', async () => {
    const diff = await mountSuspended(CzDiff, {
      props: {
        file: 'src/index.ts',
        lines: [
          { _tag: 'context', text: 'const a = 1;' },
          { _tag: 'removed', text: 'const b = 2;' },
          { _tag: 'added', text: 'const b = 3;' },
        ],
      },
    });

    expect(diff.text()).toContain('src/index.ts');
    const lines = diff.findAll('[data-line]').map((line) => line.text());
    expect(lines).toEqual(['const a = 1;', '- const b = 2;', '+ const b = 3;']);
    // The markers carry the meaning, so no assistive technology may skip them.
    expect(diff.find('[aria-hidden="true"]').exists()).toBe(false);
  });

  it('numbers the lines and marks the base line when any line has a number', async () => {
    const diff = await mountSuspended(CzDiff, {
      props: {
        lines: [
          { _tag: 'context', text: 'a', oldLine: 1, newLine: 1 },
          { _tag: 'removed', text: 'b', oldLine: 2 },
          { _tag: 'added', text: 'B', newLine: 2 },
        ],
      },
    });

    const rows = diff.findAll('[data-line]');
    expect(rows.map((row) => row.attributes('data-old-line'))).toEqual(['1', '2', undefined]);
    expect(rows[1]?.find('[data-gutter-old]').text()).toBe('2');
    expect(rows[1]?.find('[data-gutter-new]').text()).toBe('');
    expect(rows[2]?.find('[data-gutter-new]').text()).toBe('2');
    // The marker says what a line is; a screen reader skips the numbers.
    expect(rows[1]?.find('[data-gutter-old]').attributes('aria-hidden')).toBe('true');
    expect(rows[2]?.find('[data-gutter-new]').attributes('aria-hidden')).toBe('true');
  });

  it('renders no gutter when no line has a number', async () => {
    const diff = await mountSuspended(CzDiff, {
      props: { lines: [{ _tag: 'added', text: 'x' }] },
    });

    expect(diff.find('[data-gutter-old]').exists()).toBe(false);
    expect(diff.find('[data-line]').attributes('data-old-line')).toBeUndefined();
  });

  it('marks only the cited new lines and names the mark', async () => {
    const diff = await mountSuspended(CzDiff, {
      props: { lines: CITABLE, cited: { lines: [2], label: 'cited line' } },
    });

    const cited = diff.findAll('[data-cited]');
    expect(cited).toHaveLength(1);
    expect(cited[0]?.text()).toContain('cited line');
    // The code cell: the label "cited line" also has a "c" in it.
    expect(cited[0]?.find('span:last-child').text()).toBe('c');
  });

  it('marks nothing for a cited line the diff does not contain', async () => {
    const diff = await mountSuspended(CzDiff, {
      props: { lines: CITABLE, cited: { lines: [99], label: 'cited line' } },
    });

    expect(diff.find('[data-cited]').exists()).toBe(false);
    expect(diff.text()).not.toContain('cited line');
  });

  it('sets the code and its caption at 14 px for md, with a comfortable line', async () => {
    const uno = await createGenerator(unoConfig);
    const diff = await mountSuspended(CzDiff, {
      props: { file: 'src/a.ts', lines: CITABLE, size: 'md' },
    });
    // happy-dom lays nothing out, so the test reads the stylesheet that the classes produce. The
    // preflight holds the values of the theme variables that the utilities name.
    const declared = async (selector: string, property: string) => {
      const classes = diff.get(selector).classes().join(' ');
      const { css } = await uno.generate(classes, { preflights: false });
      const declarations = [...css.matchAll(new RegExp(`[{;\\s]${property}:\\s*([^;}]+)`, 'g'))];
      const value = declarations.at(-1)?.[1] ?? '';
      const variable = /var\((--text-[\w-]+)\)/.exec(value)?.[1];
      if (!variable) return value;
      const theme = (await uno.generate(classes)).css;
      return new RegExp(`${variable}:\\s*([^;}]+)`).exec(theme)?.[1];
    };

    expect(await declared('figcaption', 'font-size')).toBe('0.875rem');
    expect(await declared('figcaption + div', 'font-size')).toBe('0.875rem');
    expect(await declared('figcaption + div', 'line-height')).toContain('1.75');
  });

  it('shows one number column when asked', async () => {
    const diff = await mountSuspended(CzDiff, { props: { lines: CITABLE, numbers: 'new' } });

    expect(diff.findAll('[data-gutter-old]')).toHaveLength(0);
    expect(diff.findAll('[data-gutter-new]').map((cell) => cell.text())).toEqual(['1', '', '2']);
  });

  it('puts the scrolling code in the tab order under its name', async () => {
    const diff = await mountSuspended(CzDiff, {
      props: { lines: CITABLE, scrollLabel: 'src/a.ts' },
    });

    const box = diff.get('[role="region"]');
    expect(box.attributes('aria-label')).toBe('src/a.ts');
    expect(box.attributes('tabindex')).toBe('0');
  });

  it('adds no tab stop without a name for the code', async () => {
    const diff = await mountSuspended(CzDiff, { props: { lines: CITABLE } });

    expect(diff.find('[tabindex]').exists()).toBe(false);
  });

  it('shows the initials of a name without an image', async () => {
    const two = await mountSuspended(CzAvatar, { props: { name: 'Ren Ito' } });
    expect(two.text()).toBe('RI');

    const one = await mountSuspended(CzAvatar, { props: { name: 'ren' } });
    expect(one.text()).toBe('R');
  });

  it('shows the image of an avatar named after its person', async () => {
    // happy-dom reports every image as complete with no width, which reads as a broken image. A
    // browser reports an image that is still loading as incomplete.
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(false);
    const avatar = await mountSuspended(CzAvatar, {
      props: { name: 'Ren Ito', src: '/avatars/ren.png' },
    });

    expect(avatar.get('img').attributes('alt')).toBe('Ren Ito');
  });

  it('shows the initials when the image fails, and tries again with a new image', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(false);
    const avatar = await mountSuspended(CzAvatar, {
      props: { name: 'Ren Ito', src: '/avatars/missing.png' },
    });

    await avatar.get('img').trigger('error');
    expect(avatar.find('img').exists()).toBe(false);
    expect(avatar.text()).toBe('RI');

    await avatar.setProps({ src: '/avatars/ren.png' });
    expect(avatar.get('img').attributes('src')).toBe('/avatars/ren.png');
  });

  it('shows the initials when the image failed before the page became interactive', async () => {
    // A server-rendered image can fail before hydration attaches the error listener, so the event
    // never reaches the component. The image then reports itself complete with no width.
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(0);

    const avatar = await mountSuspended(CzAvatar, {
      props: { name: 'Ren Ito', src: '/avatars/missing.png' },
    });
    await nextTick();

    expect(avatar.find('img').exists()).toBe(false);
    expect(avatar.text()).toBe('RI');
  });

  it('upper-cases initials without the host locale unless a locale is given', async () => {
    // Turkish upper-cases a dotted `i` to `İ`; without a locale the result must not depend on it.
    // The spy stands in for a host whose default locale is Turkish.
    const upperCase = String.prototype.toLocaleUpperCase;
    vi.spyOn(String.prototype, 'toLocaleUpperCase').mockImplementation(function (
      this: string,
      locales?: Intl.LocalesArgument,
    ) {
      return upperCase.call(this, locales ?? 'tr');
    });

    const plain = await mountSuspended(CzAvatar, { props: { name: 'ilker' } });
    expect(plain.text()).toBe('I');

    const turkish = await mountSuspended(CzAvatar, { props: { name: 'ilker', locale: 'tr' } });
    expect(turkish.text()).toBe('İ');
  });

  it('renders nothing for a count of zero', async () => {
    const empty = await mountSuspended(CzCountBadge, { props: { count: 0, tone: 'accent' } });
    expect(empty.find('span').exists()).toBe(false);
    expect(empty.text()).toBe('');

    const waiting = await mountSuspended(CzCountBadge, { props: { count: 3, tone: 'accent' } });
    expect(waiting.text()).toBe('3');
  });

  it('selects a row on Enter through v-model', async () => {
    const table = await mountSuspended(CzDataTable, {
      props: {
        columns: COLUMNS,
        rows: ROWS,
        rowKey: taskKey,
        label: 'Tasks',
        selected: undefined,
        'onUpdate:selected': (key: string | undefined) => table.setProps({ selected: key }),
      },
    });

    const [first] = table.findAll('tbody tr');
    if (!first) throw new Error('The table rows did not render.');
    press(first.element, 'Enter');
    await nextTick();

    expect(table.emitted('update:selected')).toEqual([['task-1']]);
    expect(first.attributes('aria-current')).toBe('true');
  });

  it('pulses a skeleton only where the device allows motion', async () => {
    const skeleton = await mountSuspended(CzSkeleton);
    const classes = skeleton.classes().join(' ');

    // The skeleton renders the same markup everywhere; the app's stylesheet decides. happy-dom
    // does not evaluate media queries, so the test generates that stylesheet from the classes.
    const { css } = await (
      await createGenerator(unoConfig)
    ).generate(classes, {
      preflights: false,
    });
    const media = '@media (prefers-reduced-motion: no-preference)';
    expect(css).toContain(media);
    const outside = css.slice(0, css.indexOf(media));
    expect(outside).not.toMatch(/animation/);
    expect(css.slice(css.indexOf(media))).toMatch(/animation:\s*pulse/);
  });
});
