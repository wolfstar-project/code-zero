import type { Page } from '@playwright/test';

/** `self-hosted` is the editable dashboard source; `cloud` is an Organization owner's limits. */
export type SettingsScenario = 'self-hosted' | 'cloud';

const BOUNDS = {
  maxConcurrentTasks: { minimum: 1, maximum: 64 },
  commandTimeoutMinutes: { minimum: 1, maximum: 1440 },
};
const SERVICES = [
  { service: 'sandbox', configured: true },
  { service: 'database', configured: true },
  { service: 'mail', configured: false },
];
const EXECUTION = {
  maxConcurrentTasks: 4,
  commandTimeoutMinutes: 60,
  allowedModes: ['observe', 'suggest', 'fix', 'autonomous'],
  maxNetwork: 'restricted',
};

const VIEWS = {
  'self-hosted': {
    edition: 'self-hosted',
    source: 'dashboard',
    editable: true,
    filePath: null,
    state: {
      ok: true,
      settings: {
        execution: EXECUTION,
        model: { provider: 'anthropic', name: 'claude-sonnet' },
        runner: { isolation: 'container', engine: 'docker', image: 'ghcr.io/acme/runner:1' },
      },
      saved: { by: 'mara@acme.example', at: '2026-10-18T10:00:00.000Z' },
      warnings: [],
    },
    services: SERVICES,
    bounds: BOUNDS,
  },
  cloud: {
    edition: 'cloud',
    services: SERVICES,
    plan: EXECUTION,
    organization: {
      id: 'org_acme',
      role: 'owner',
      editable: true,
      limits: {
        maxConcurrentTasks: 2,
        commandTimeoutMinutes: null,
        allowedModes: ['observe', 'suggest'],
      },
      invalid: false,
      effective: {
        ...EXECUTION,
        maxConcurrentTasks: 2,
        allowedModes: ['observe', 'suggest'],
      },
    },
    bounds: BOUNDS,
  },
};

/** Answers `settings.get` as it does for someone who may manage the deployment settings. */
export async function seedSettings(page: Page, scenario: SettingsScenario): Promise<void> {
  await page.route('**/rpc/settings/get', (route) =>
    route.fulfill({ json: { json: VIEWS[scenario] } }),
  );
}
