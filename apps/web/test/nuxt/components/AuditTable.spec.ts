import { mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuditTable from '~~/modules/audit/components/Table.vue';
import type { AuditRow } from '~~/modules/audit/types/audit';

const RECORDED: AuditRow[] = [
  {
    id: 'control:audit_1',
    occurredAt: '2026-08-09T10:00:00.000Z',
    actorName: 'release-manager',
    actorKind: 'principal',
    action: 'task.created',
    target: 'task:cz_1',
    outcome: 'success',
    details: 'repository=acme/app · mode=observe',
  },
  {
    id: 'control:audit_2',
    occurredAt: '2026-08-09T09:59:00.000Z',
    actorName: 'ci',
    actorKind: 'principal',
    action: 'task.create',
    target: '',
    outcome: 'denied',
    details: 'reason=mode-not-granted',
  },
  {
    id: 'auth:2026-08-09T09:58:00.000Z:sign-in:0',
    occurredAt: '2026-08-09T09:58:00.000Z',
    actorName: 'sam@example.com',
    actorKind: 'user',
    action: 'user.sign_in',
    target: '',
    // No outcome: the hosted trail records none.
    details: 'IT · Milan',
  },
];

/**
 * A route the signed-out test session may open. `/audit` itself redirects to the sign-in page, and
 * the table reads and writes only the query, whatever the path.
 */
const PATH = '/login';

/** Mounts the table with the URL it should read its filters from. */
async function mountTable(
  props: { rows: AuditRow[]; pending?: boolean; error?: 'forbidden' | 'unauthorized' | 'generic' },
  query: Record<string, string> = {},
) {
  await useRouter().push({ path: PATH, query });
  return mountSuspended(AuditTable, { props, route: { path: PATH, query } });
}

const cellTexts = (wrapper: Awaited<ReturnType<typeof mountTable>>, row: number): string[] =>
  wrapper
    .findAll('tbody tr')
    [row]?.findAll('td')
    .map((cell) => cell.text()) ?? [];

describe('AuditTable', () => {
  beforeEach(async () => {
    await useRouter().push({ path: PATH, query: {} });
  });

  it('has the columns time, actor, action, target and outcome, in that order', async () => {
    const wrapper = await mountTable({ rows: RECORDED });

    expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
      'Time',
      'Actor',
      'Action',
      'Target',
      'Outcome',
    ]);
  });

  it('shows one row per recorded action, with actor, action, target and outcome', async () => {
    const wrapper = await mountTable({ rows: RECORDED });

    expect(wrapper.findAll('tbody tr')).toHaveLength(3);
    const [, actor, action, target, outcome] = cellTexts(wrapper, 0);
    expect(actor).toBe('release-manager');
    expect(action).toBe('task.created');
    expect(target).toContain('task:cz_1');
    expect(outcome).toBe('success');
    expect(cellTexts(wrapper, 1)[4]).toBe('denied');
  });

  it('claims no outcome for a row whose source records none', async () => {
    const wrapper = await mountTable({ rows: [RECORDED[2] as AuditRow] });

    // The outcome cell is the last one; it must not borrow a verdict the hosted trail never gave.
    expect(wrapper.findAll('tbody tr td').at(-1)?.text()).toBe('');
    expect(wrapper.text()).not.toContain('success');
  });

  it('shows time, action and outcome on one line for a phone row', async () => {
    const wrapper = await mountTable({ rows: RECORDED });

    const line = wrapper.findAll('ul li')[0];
    expect(line?.findAll('time')).toHaveLength(1);
    expect(line?.text()).toContain('task.created');
    expect(line?.text()).toContain('success');
    expect(line?.text()).not.toContain('release-manager');
  });

  it('puts the actor the reader types in the URL', async () => {
    const wrapper = await mountTable({ rows: RECORDED });

    await wrapper.get('input[name="actor"]').setValue('  ops@x ');

    await vi.waitFor(() => {
      expect(useRoute().query.actor).toBe('ops@x');
    });
    expect(useRoute().query.action).toBeUndefined();
  });

  it('drops a pause still running when the reader leaves the page', async () => {
    const wrapper = await mountTable({ rows: RECORDED });

    await wrapper.get('input[name="actor"]').setValue('ops');
    wrapper.unmount();
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(useRoute().query.actor).toBeUndefined();
  });

  it('limits what the fields take to what the server accepts', async () => {
    const wrapper = await mountTable({ rows: RECORDED });

    expect(wrapper.get('input[name="actor"]').attributes('maxlength')).toBe('256');
    expect(wrapper.get('input[name="action"]').attributes('maxlength')).toBe('128');
  });

  it('hides the filters when the read is refused', async () => {
    const wrapper = await mountTable({ rows: [], error: 'forbidden' });

    expect(wrapper.find('input').exists()).toBe(false);
    expect(wrapper.find('form').exists()).toBe(false);
  });

  it('keeps the filters for an error the reader can retry', async () => {
    const wrapper = await mountTable({ rows: [], error: 'generic' });

    expect(wrapper.find('input[name="actor"]').exists()).toBe(true);
  });

  it('gives a phone row the full action as a title', async () => {
    const wrapper = await mountTable({ rows: RECORDED });

    expect(wrapper.get('ul li span[title]').attributes('title')).toBe('task.created');
  });

  it('puts the action the reader types in the URL, beside the actor', async () => {
    const wrapper = await mountTable({ rows: RECORDED }, { actor: 'ops@x' });

    await wrapper.get('input[name="action"]').setValue('task.created');

    await vi.waitFor(() => {
      expect(useRoute().query).toMatchObject({ actor: 'ops@x', action: 'task.created' });
    });
  });

  it('waits for a pause in typing before it changes the URL', async () => {
    const wrapper = await mountTable({ rows: RECORDED });
    const push = vi.spyOn(useRouter(), 'push');

    await wrapper.get('input[name="actor"]').setValue('o');
    await wrapper.get('input[name="actor"]').setValue('ops');

    await vi.waitFor(() => {
      expect(useRoute().query.actor).toBe('ops');
    });
    expect(push).toHaveBeenCalledOnce();
  });

  it('fills the fields from the URL and names every field', async () => {
    const wrapper = await mountTable(
      { rows: RECORDED },
      { actor: 'ops@x', action: 'task.created' },
    );

    expect(wrapper.get('input[name="actor"]').element).toHaveProperty('value', 'ops@x');
    expect(wrapper.get('input[name="action"]').element).toHaveProperty('value', 'task.created');
    // A visible label, not a placeholder or a hidden one: it stays once a value is typed.
    for (const [name, text] of [
      ['actor', 'Actor'],
      ['action', 'Action'],
    ] as const) {
      const id = wrapper.get(`input[name="${name}"]`).attributes('id');
      const label = wrapper.get(`label[for="${id}"]`);
      expect(label.text()).toBe(text);
      expect(label.classes()).not.toContain('sr-only');
    }
  });

  it('follows the Back button into the fields', async () => {
    const wrapper = await mountTable({ rows: RECORDED }, { actor: 'ops@x' });

    await useRouter().push({ path: PATH, query: { actor: 'sam@example.com' } });

    await vi.waitFor(() => {
      expect(wrapper.get('input[name="actor"]').element).toHaveProperty('value', 'sam@example.com');
    });
  });

  it('clears both filters with one button', async () => {
    const wrapper = await mountTable(
      { rows: RECORDED },
      { actor: 'ops@x', action: 'task.created' },
    );

    await wrapper.get('button[data-clear]').trigger('click');

    await vi.waitFor(() => {
      expect(useRoute().query).toEqual({});
    });
    expect(wrapper.get('input[name="actor"]').element).toHaveProperty('value', '');
  });

  it('explains an empty trail rather than rendering a bare table', async () => {
    const wrapper = await mountTable({ rows: [] });

    expect(wrapper.find('tbody').exists()).toBe(false);
    expect(wrapper.text()).toContain('No actions recorded yet');
  });

  it('says no action matches the filters, not that nothing was ever recorded', async () => {
    const wrapper = await mountTable({ rows: [] }, { actor: 'nobody@x' });

    expect(wrapper.text()).toContain('No action matches these filters');
    expect(wrapper.text()).not.toContain('No actions recorded yet');
  });

  it('offers a retry for a failure the reader can do something about', async () => {
    const wrapper = await mountTable({ rows: [], error: 'generic' });

    await wrapper.get('button[data-retry]').trigger('click');

    expect(wrapper.emitted('retry')).toHaveLength(1);
  });

  it('keeps rows on screen when a load-more failure leaves some behind', async () => {
    // `error` and non-empty `rows` together mean a `loadMore`, not the initial fetch, is what
    // failed. Swapping to the error card would hide rows the reader already has for no reason.
    const wrapper = await mountTable({ rows: RECORDED, error: 'generic' });

    expect(wrapper.findAll('tbody tr')).toHaveLength(3);
    expect(wrapper.text()).toContain('release-manager');
    expect(wrapper.text()).not.toContain('The audit log could not be read');
  });

  it('shows the forbidden state, with no retry, when the reader is not an admin', async () => {
    const wrapper = await mountTable({ rows: [], error: 'forbidden' });

    // Retrying cannot grant a role, so the button that implies it would is absent.
    expect(wrapper.find('button[data-retry]').exists()).toBe(false);
    expect(wrapper.text()).toContain('admin role');
  });
});
