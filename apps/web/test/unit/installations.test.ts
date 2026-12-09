import {
  InstallationConfigurationError,
  InstallationVerificationError,
  type RepositoryModeChange,
} from '@code-zero/api';
import type { OrganizationRepositoryModeChange } from '@code-zero/database';
import {
  ForgeConfigurationError,
  type GithubAppInstallations,
  type InstallationClaim,
} from '@code-zero/forge';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  deploymentInstallationSettings,
  installationProvider,
  installationService,
  installationSettingsFromEnvironment,
  repositoryModeChangeView,
} from '../../server/utils/installations.js';

const INSTALL_PAGE = /^https:\/\/github\.com\/apps\/code-zero\/installations\/new\?state=/;
const STATE_SECRET = 'a-state-secret-of-at-least-thirty-two-characters';

/** Every installation variable, with throwaway values that are not real credentials. */
const COMPLETE = {
  GITHUB_APP_ID: '1001',
  GITHUB_APP_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\ntest\n-----END PRIVATE KEY-----',
  GITHUB_APP_CLIENT_ID: 'Iv1.client',
  GITHUB_APP_CLIENT_SECRET: 'client-secret-for-tests',
  GITHUB_APP_SLUG: 'code-zero',
  ONBOARDING_STATE_SECRET: STATE_SECRET,
};

/** A GitHub App side that answers every claim with `claim`, or fails with `error`. */
function fakeGithub(claim: InstallationClaim | Error): GithubAppInstallations {
  return {
    installUrl: (state) => `https://github.example/apps/code-zero/installations/new?state=${state}`,
    verifyUser: () => (claim instanceof Error ? Promise.reject(claim) : Promise.resolve(claim)),
    repositories: () => Promise.resolve([]),
  };
}

function modeChange(modes: {
  previousMode: 'observe' | 'suggest';
  mode: 'observe' | 'suggest';
}): OrganizationRepositoryModeChange {
  return {
    previousMode: modes.previousMode,
    repository: {
      id: 'repo_1',
      organizationId: 'org_a',
      installationId: 'inst_1',
      provider: 'github',
      externalId: '7',
      owner: 'acme',
      name: 'app',
      mode: modes.mode,
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('installationSettingsFromEnvironment', () => {
  it('stays off when no installation variable is set', () => {
    expect(installationSettingsFromEnvironment({})).toEqual({ _tag: 'Off' });
    expect(installationSettingsFromEnvironment({ GITHUB_APP_ID: '  ' })).toEqual({ _tag: 'Off' });
  });

  it('names every missing variable when only some are set', () => {
    expect(installationSettingsFromEnvironment({ GITHUB_APP_ID: '1' })).toEqual({
      _tag: 'Incomplete',
      missing: [
        'GITHUB_APP_PRIVATE_KEY',
        'GITHUB_APP_CLIENT_ID',
        'GITHUB_APP_CLIENT_SECRET',
        'GITHUB_APP_SLUG',
        'ONBOARDING_STATE_SECRET',
      ],
    });
  });

  it('refuses a state secret shorter than 32 characters', () => {
    expect(
      installationSettingsFromEnvironment({ ...COMPLETE, ONBOARDING_STATE_SECRET: 'too-short' }),
    ).toEqual({ _tag: 'Incomplete', missing: ['ONBOARDING_STATE_SECRET'] });
  });

  it('turns on with every variable set', () => {
    expect(installationSettingsFromEnvironment(COMPLETE)).toEqual({
      _tag: 'On',
      github: {
        appId: '1001',
        privateKey: COMPLETE.GITHUB_APP_PRIVATE_KEY,
        clientId: 'Iv1.client',
        clientSecret: 'client-secret-for-tests',
        slug: 'code-zero',
      },
      stateSecret: STATE_SECRET,
    });
  });
});

describe('deploymentInstallationSettings', () => {
  it('needs a database on a self-hosted deployment', () => {
    expect(deploymentInstallationSettings(COMPLETE)).toEqual({
      _tag: 'Incomplete',
      missing: ['DATABASE_URL'],
    });
    expect(
      deploymentInstallationSettings({ ...COMPLETE, DATABASE_URL: 'postgres://db.example/cz' }),
    ).toMatchObject({ _tag: 'On' });
  });

  it('reaches the database through Hyperdrive on the managed cloud', () => {
    expect(
      deploymentInstallationSettings({ ...COMPLETE, CODE_ZERO_EDITION: 'cloud' }),
    ).toMatchObject({ _tag: 'On' });
  });
});

describe('deploymentInstallationSettings edition rule', () => {
  it('needs a database when the edition is mistyped', () => {
    expect(deploymentInstallationSettings({ ...COMPLETE, CODE_ZERO_EDITION: 'clould' })).toEqual({
      _tag: 'Incomplete',
      missing: ['DATABASE_URL'],
    });
  });
});

describe('installationProvider', () => {
  it('returns the account of a verified installation', async () => {
    const provider = installationProvider(
      fakeGithub({ _tag: 'Verified', account: { login: 'acme', type: 'Organization' } }),
    );

    await expect(provider.verify({ installationId: '42', userCode: 'c' })).resolves.toEqual({
      login: 'acme',
      type: 'Organization',
    });
  });

  it('turns NotVerified into InstallationVerificationError', async () => {
    await expect(
      installationProvider(fakeGithub({ _tag: 'NotVerified' })).verify({
        installationId: '42',
        userCode: 'c',
      }),
    ).rejects.toBeInstanceOf(InstallationVerificationError);
  });

  it('turns a refused App credential into InstallationConfigurationError', async () => {
    const refused = new ForgeConfigurationError('github', 'GitHub refused the App client secret');

    await expect(
      installationProvider(fakeGithub(refused)).verify({ installationId: '42', userCode: 'c' }),
    ).rejects.toBeInstanceOf(InstallationConfigurationError);
  });
});

describe('installationProvider repositories', () => {
  it('turns a refused App credential into InstallationConfigurationError', async () => {
    const github: GithubAppInstallations = {
      ...fakeGithub({ _tag: 'NotVerified' }),
      repositories: () =>
        Promise.reject(new ForgeConfigurationError('github', 'GitHub refused the App key')),
    };

    await expect(installationProvider(github).repositories('42')).rejects.toBeInstanceOf(
      InstallationConfigurationError,
    );
  });

  it('lets other failures through', async () => {
    const github: GithubAppInstallations = {
      ...fakeGithub({ _tag: 'NotVerified' }),
      repositories: () => Promise.reject(new Error('socket closed')),
    };

    await expect(installationProvider(github).repositories('42')).rejects.toThrow('socket closed');
  });
});

describe('repositoryModeChangeView', () => {
  it('keeps the Mode a change replaced', () => {
    const view: RepositoryModeChange = repositoryModeChangeView(
      modeChange({ previousMode: 'observe', mode: 'suggest' }),
    );

    expect(view).toEqual({
      previousMode: 'observe',
      repository: {
        id: 'repo_1',
        installationId: 'inst_1',
        provider: 'github',
        owner: 'acme',
        name: 'app',
        mode: 'suggest',
      },
    });
  });
});

describe('installationService', () => {
  it('gives no service when the configuration is incomplete, and names what is missing once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(installationService({ GITHUB_APP_ID: '1' })).toBeUndefined();
    expect(installationService({ GITHUB_APP_ID: '1' })).toBeUndefined();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('GITHUB_APP_PRIVATE_KEY');
  });

  it('gives no service and logs nothing when no installation variable is set', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(installationService({})).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it('never names a secret value in what it logs', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(
      installationService({ ...COMPLETE, ONBOARDING_STATE_SECRET: 'short-secret-value' }),
    ).toBeUndefined();

    const logged = warn.mock.calls.flat().map(String).join('\n');
    expect(logged).toContain('ONBOARDING_STATE_SECRET');
    expect(logged).not.toContain('short-secret-value');
    expect(logged).not.toContain(COMPLETE.GITHUB_APP_CLIENT_SECRET);
  });

  it('gives a service that sends a person to the App install page', async () => {
    const service = installationService({ ...COMPLETE, CODE_ZERO_EDITION: 'cloud' });

    const state = await service?.state.sign({ userId: 'usr_1', organizationId: 'org_a' });
    expect(service?.provider.installUrl(state ?? '')).toMatch(INSTALL_PAGE);
  });
});
