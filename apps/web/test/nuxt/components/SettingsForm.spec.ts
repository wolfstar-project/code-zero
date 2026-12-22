import type { OrganizationSettingsView, SettingsView } from '@code-zero/api';
import { mountSuspended } from '@nuxt/test-utils/runtime';
import { ORPCError } from '@orpc/client';
import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SettingsForm from '~~/modules/settings/components/Form.vue';
import OrganizationLimits from '~~/modules/settings/components/OrganizationLimits.vue';
import type { SelfHostedSettingsView, SettingsInput } from '~~/modules/settings/utils/form';

import { choose, labelled } from '../helpers/labelled';

/**
 * The dashboard-source form: it edits, sends, and shows the server's verdict beside each field.
 * The save is a prop, so these specs hand it a stub and the router is never reached.
 */
const VIEW: SelfHostedSettingsView = {
  edition: 'self-hosted',
  source: 'dashboard',
  editable: true,
  filePath: null,
  state: {
    ok: true,
    settings: {
      execution: {
        maxConcurrentTasks: 4,
        commandTimeoutMinutes: 30,
        allowedModes: ['observe', 'suggest', 'fix', 'autonomous'],
        maxNetwork: 'full',
      },
      model: null,
      runner: { isolation: 'container', engine: 'docker', image: 'ghcr.io/acme/runner:1' },
    },
    saved: { by: 'admin@example.com', at: '2026-10-18T10:00:00.000Z' },
    warnings: [],
  },
  services: [],
  bounds: {
    maxConcurrentTasks: { minimum: 1, maximum: 64 },
    commandTimeoutMinutes: { minimum: 1, maximum: 1440 },
  },
};

const ORGANIZATION: OrganizationSettingsView = {
  id: 'org_acme',
  role: 'owner',
  editable: true,
  limits: { maxConcurrentTasks: null, commandTimeoutMinutes: null, allowedModes: null },
  invalid: false,
  effective: null,
};

const mounted: { unmount: () => void }[] = [];

/** Attached to the document, because a select opens its options there and takes focus. */
async function mountForm(save = vi.fn<(input: SettingsInput) => Promise<SettingsView>>()) {
  const wrapper = await mountSuspended(SettingsForm, {
    props: { view: VIEW, save },
    attachTo: document.body,
  });
  mounted.push(wrapper);
  return wrapper;
}

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
});

describe('SettingsForm', () => {
  it('shows the server issues beside the fields they name, and keeps the draft', async () => {
    const save = vi.fn<(input: SettingsInput) => Promise<SettingsView>>().mockRejectedValue(
      new ORPCError('BAD_REQUEST', {
        data: {
          issues: [
            {
              path: '$.execution.command_timeout_minutes',
              message: 'Expected an integer from 1 to 1440.',
            },
          ],
        },
      }),
    );
    const wrapper = await mountForm(save);

    await labelled(wrapper, 'Timeout per command').setValue('5000');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]?.[0].execution.commandTimeoutMinutes).toBe(5000);
    const timeout = labelled(wrapper, 'Timeout per command');
    expect(timeout.attributes('aria-invalid')).toBe('true');
    const description = (timeout.attributes('aria-describedby') ?? '')
      .split(' ')
      .map((id) => wrapper.find(`[id="${id}"]`).text())
      .join(' ');
    expect(description).toContain('Expected an integer from 1 to 1440.');
    expect(wrapper.text()).toContain('Some values were refused.');
    expect((timeout.element as HTMLInputElement).value).toBe('5000');
    expect(wrapper.emitted('saved')).toBeUndefined();
  });

  it('emits the stored view once the server accepts the save', async () => {
    const save = vi.fn<(input: SettingsInput) => Promise<SettingsView>>().mockResolvedValue(VIEW);
    const wrapper = await mountForm(save);

    await labelled(wrapper, 'Max concurrent tasks').setValue('2');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(save.mock.calls[0]?.[0]).toMatchObject({
      execution: { maxConcurrentTasks: 2 },
      runner: { isolation: 'container', engine: 'docker', image: 'ghcr.io/acme/runner:1' },
    });
    expect(wrapper.emitted('saved')?.[0]).toEqual([VIEW]);
  });

  it('sends the modes and the network access a person picks', async () => {
    const save = vi.fn<(input: SettingsInput) => Promise<SettingsView>>().mockResolvedValue(VIEW);
    const wrapper = await mountForm(save);

    await labelled(wrapper, 'Fix').trigger('click');
    await choose(wrapper, 'Max network access', 'None');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(save.mock.calls[0]?.[0].execution).toMatchObject({
      allowedModes: ['observe', 'suggest', 'autonomous'],
      maxNetwork: 'none',
    });
  });

  it('toggles a mode when a person clicks its label', async () => {
    const wrapper = await mountForm();
    const label = wrapper.findAll('label').find((candidate) => candidate.text() === 'Fix');
    expect(labelled(wrapper, 'Fix').attributes('aria-checked')).toBe('true');

    await label?.trigger('click');

    expect(labelled(wrapper, 'Fix').attributes('aria-checked')).toBe('false');
  });

  it('keeps observe on and out of reach, since no deployment can drop it', async () => {
    const wrapper = await mountForm();

    const observe = labelled(wrapper, 'Observe');
    expect(observe.attributes('aria-checked')).toBe('true');
    expect(observe.attributes('disabled')).toBeDefined();
  });

  it('offers the model fields only when one model is imposed on every run', async () => {
    const wrapper = await mountForm();

    expect(wrapper.text()).not.toContain('Model name');
    await choose(wrapper, 'Model choice', 'One model for every run');
    expect(labelled(wrapper, 'Model name').exists()).toBe(true);
    expect(labelled(wrapper, 'Provider').text()).toBe('openai');
  });
});

describe('SettingsOrganizationLimits', () => {
  it('sends the modes an owner leaves on once they restrict the plan', async () => {
    const save = vi.fn().mockResolvedValue(ORGANIZATION);
    const wrapper = await mountSuspended(OrganizationLimits, {
      props: { organization: ORGANIZATION, plan: null, bounds: VIEW.bounds, save },
    });
    mounted.push(wrapper);

    await labelled(wrapper, 'Allow fewer modes than the plan').trigger('click');
    await labelled(wrapper, 'Autonomous').trigger('click');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(save).toHaveBeenCalledWith({
      organizationId: 'org_acme',
      limits: {
        maxConcurrentTasks: null,
        commandTimeoutMinutes: null,
        allowedModes: ['observe', 'suggest', 'fix'],
      },
    });
  });
});
