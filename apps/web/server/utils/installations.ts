import {
  createInstallationState,
  InstallationConfigurationError,
  InstallationVerificationError,
  type InstallationProvider,
  type InstallationService,
  type InstallationStore,
  type InstallationView,
  type RepositoryModeChange,
  type SelectedRepositoryView,
} from '@code-zero/api';
import { editionFromEnvironment } from '@code-zero/config';
import {
  attachInstallation,
  findInstallation,
  InstallationAlreadyAttachedError,
  listInstallations,
  listOrganizationRepositories,
  optionalDatabaseUrlFromEnvironment,
  removeOrganizationRepository,
  selectRepositories,
  setOrganizationRepositoryMode,
  type InstallationDatabase,
  type InstallationRecord,
  type OrganizationRepositoryModeChange,
  type OrganizationRepositoryRecord,
} from '@code-zero/database';
import {
  ForgeConfigurationError,
  githubAppInstallations,
  type GithubAppInstallations,
  type GithubAppInstallationsOptions,
} from '@code-zero/forge';

import { database } from './database.js';
import { organizationMemberships } from './memberships.js';

type Environment = Readonly<Record<string, string | undefined>>;

/** What the environment says about the installation service. */
export type InstallationSettings =
  /** No installation variable is set. */
  | { readonly _tag: 'Off' }
  /** Some are set. `missing` names the variables that are absent or invalid, never a value. */
  | { readonly _tag: 'Incomplete'; readonly missing: readonly string[] }
  | {
      readonly _tag: 'On';
      readonly github: GithubAppInstallationsOptions;
      readonly stateSecret: string;
    };

/** The GitHub App variables, in the order an operator is told about them. */
const GITHUB_APP_VARIABLES = {
  appId: 'GITHUB_APP_ID',
  privateKey: 'GITHUB_APP_PRIVATE_KEY',
  clientId: 'GITHUB_APP_CLIENT_ID',
  clientSecret: 'GITHUB_APP_CLIENT_SECRET',
  slug: 'GITHUB_APP_SLUG',
} as const;
const STATE_SECRET_VARIABLE = 'ONBOARDING_STATE_SECRET';
const DATABASE_VARIABLE = 'DATABASE_URL';
/** The shortest state secret `createInstallationState` accepts. */
const MINIMUM_STATE_SECRET_LENGTH = 32;

/**
 * Read the GitHub App and the state secret from the environment.
 *
 * A blank value counts as unset. The App's webhook uses the existing `GITHUB_WEBHOOK_SECRET`, so it
 * has no variable here.
 */
export function installationSettingsFromEnvironment(
  environment: Environment,
): InstallationSettings {
  const value = (name: string): string | undefined => {
    const raw = environment[name];
    return raw === undefined || raw.trim().length === 0 ? undefined : raw;
  };
  const names = [...Object.values(GITHUB_APP_VARIABLES), STATE_SECRET_VARIABLE];
  if (names.every((name) => value(name) === undefined)) return { _tag: 'Off' };

  const appId = value(GITHUB_APP_VARIABLES.appId);
  const privateKey = value(GITHUB_APP_VARIABLES.privateKey);
  const clientId = value(GITHUB_APP_VARIABLES.clientId);
  const clientSecret = value(GITHUB_APP_VARIABLES.clientSecret);
  const slug = value(GITHUB_APP_VARIABLES.slug);
  const stateSecret = value(STATE_SECRET_VARIABLE);
  if (
    appId === undefined ||
    privateKey === undefined ||
    clientId === undefined ||
    clientSecret === undefined ||
    slug === undefined ||
    stateSecret === undefined ||
    stateSecret.length < MINIMUM_STATE_SECRET_LENGTH
  ) {
    const missing: string[] = Object.values(GITHUB_APP_VARIABLES).filter(
      (name) => value(name) === undefined,
    );
    if (stateSecret === undefined || stateSecret.length < MINIMUM_STATE_SECRET_LENGTH)
      missing.push(STATE_SECRET_VARIABLE);
    return { _tag: 'Incomplete', missing };
  }
  return { _tag: 'On', github: { appId, privateKey, clientId, clientSecret, slug }, stateSecret };
}

/**
 * The installation settings, with the store the service writes to.
 *
 * The managed cloud reaches Postgres through its Hyperdrive binding, which is resolved per request,
 * so it needs no `DATABASE_URL`. A self-hosted deployment may run without Postgres at all; there,
 * the service stays off until `DATABASE_URL` names one.
 */
export function deploymentInstallationSettings(environment: Environment): InstallationSettings {
  const settings = installationSettingsFromEnvironment(environment);
  if (settings._tag !== 'On') return settings;
  // Only an edition the environment names as `cloud` reaches Postgres through Hyperdrive. A
  // mistyped edition resolves to `cloud` in `deploymentIdentity`, which must not skip the check.
  const edition = editionFromEnvironment(environment);
  const reachesStore =
    (edition.ok && edition.value === 'cloud') ||
    optionalDatabaseUrlFromEnvironment(environment) !== undefined;
  return reachesStore ? settings : { _tag: 'Incomplete', missing: [DATABASE_VARIABLE] };
}

function installationView(record: InstallationRecord): InstallationView {
  return {
    id: record.id,
    provider: record.provider,
    externalId: record.externalId,
    accountLogin: record.accountLogin,
    accountType: record.accountType,
    suspended: record.suspended,
  };
}

function repositoryView(record: OrganizationRepositoryRecord): SelectedRepositoryView {
  return {
    id: record.id,
    installationId: record.installationId,
    provider: record.provider,
    owner: record.owner,
    name: record.name,
    mode: record.mode,
  };
}

/** Record to view for `setRepositoryMode`: keeps `previousMode`, so the audit event can name it. */
export function repositoryModeChangeView(
  change: OrganizationRepositoryModeChange,
): RepositoryModeChange {
  return { previousMode: change.previousMode, repository: repositoryView(change.repository) };
}

/**
 * The installation store over Postgres. Membership is read through `organizationMemberships()`, so
 * the installation procedures and the Task reads ask one rule.
 */
export function postgresInstallationStore(
  openDatabase: () => InstallationDatabase,
): InstallationStore {
  const memberships = organizationMemberships();
  return {
    membership: (organizationId, userId) => memberships.membership(organizationId, userId),
    attach: (input) =>
      attachInstallation(openDatabase(), input).then(
        (record) => ({ ok: true as const, installation: installationView(record) }),
        (error: unknown) => {
          if (error instanceof InstallationAlreadyAttachedError)
            return { ok: false as const, reason: 'taken' as const };
          throw error;
        },
      ),
    list: async (organizationId) =>
      (await listInstallations(openDatabase(), organizationId)).map(installationView),
    find: async (organizationId, installationId) => {
      const record = await findInstallation(openDatabase(), organizationId, installationId);
      return record ? installationView(record) : null;
    },
    select: async ({ organizationId, installationId, repositories }) => {
      const saved = await selectRepositories(openDatabase(), {
        organizationId,
        installationId,
        repositories: repositories.map(({ externalId, owner, name, mode }) => ({
          externalId,
          owner,
          name,
          ...(mode === undefined ? {} : { mode }),
        })),
      });
      return saved.map(repositoryView);
    },
    listRepositories: async (organizationId) =>
      (await listOrganizationRepositories(openDatabase(), organizationId)).map(repositoryView),
    removeRepository: (organizationId, id) =>
      removeOrganizationRepository(openDatabase(), organizationId, id),
    setRepositoryMode: async (organizationId, id, mode) => {
      const change = await setOrganizationRepositoryMode(openDatabase(), organizationId, id, mode);
      return change ? repositoryModeChangeView(change) : null;
    },
  };
}

/**
 * The GitHub App as the API's `InstallationProvider`.
 *
 * A claim GitHub does not confirm becomes `InstallationVerificationError`, which the API answers
 * as a refusal. A refused App credential becomes `InstallationConfigurationError`, which it
 * answers as a server error, because no person can fix it by trying again.
 */
export function installationProvider(github: GithubAppInstallations): InstallationProvider {
  return {
    installUrl: (state) => github.installUrl(state),
    async verify(input) {
      const claim = await github.verifyUser(input).catch(refuseMisconfiguration);
      if (claim._tag === 'NotVerified') throw new InstallationVerificationError();
      return { login: claim.account.login, type: claim.account.type };
    },
    repositories: (installationId) =>
      github.repositories(installationId).catch(refuseMisconfiguration),
  };
}

/** A refused App credential is a server fault, whichever GitHub call found it. */
function refuseMisconfiguration(error: unknown): never {
  if (error instanceof ForgeConfigurationError)
    throw new InstallationConfigurationError(error.message);
  throw error;
}

/** Messages already logged, so a misconfiguration is reported once and not on every request. */
const warned = new Set<string>();

function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(message);
}

/** The service this process built last, reused while the settings stay the same. */
let built: { readonly key: string; readonly service: InstallationService } | undefined;

/**
 * The installation service both transports put into the oRPC context.
 *
 * `undefined` for `Off` and for `Incomplete`: `installations.*` then answer `NOT_IMPLEMENTED`, as
 * before, and every other procedure keeps working. `Incomplete` logs the missing names once. It
 * never throws, because `tasks.list` and `dashboard.overview` share the context build.
 */
export function installationService(
  environment: Environment = process.env,
): InstallationService | undefined {
  const settings = deploymentInstallationSettings(environment);
  if (settings._tag === 'Off') return undefined;
  if (settings._tag === 'Incomplete') {
    warnOnce(
      `[installations] The installation service is off. These variables are missing or invalid: ${settings.missing.join(', ')}.`,
    );
    return undefined;
  }
  const key = JSON.stringify(settings);
  if (built?.key !== key) {
    built = {
      key,
      service: {
        provider: installationProvider(githubAppInstallations(settings.github)),
        store: postgresInstallationStore(database),
        state: createInstallationState(settings.stateSecret),
      },
    };
  }
  return built.service;
}
