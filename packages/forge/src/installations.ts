import type { FetchLike, ForgeProvider } from 'forges';
import { createFetcher } from 'forges/kit';

import { connectionFactory } from './connections.js';
import { ForgeConfigurationError, guarded } from './errors.js';

/** The GitHub App a deployment installs, and the OAuth client it proves users with. */
export interface GithubAppInstallationsOptions {
  readonly appId: string;
  readonly privateKey: string;
  readonly clientId: string;
  readonly clientSecret: string;
  /** The app's URL name, as in `https://github.com/apps/<slug>`. */
  readonly slug: string;
  /** Injected for tests and for runtimes with a non-global `fetch`. */
  readonly fetch?: FetchLike;
}

/** The account an installation is installed on. */
export interface InstalledAccount {
  readonly login: string;
  readonly type: string;
}

/** Whether the person who came back from GitHub can see the installation they claim. */
export type InstallationClaim =
  | { readonly _tag: 'Verified'; readonly account: InstalledAccount }
  | { readonly _tag: 'NotVerified' };

/** A repository an installation can see, named by GitHub's id. */
export interface InstallationRepository {
  readonly externalId: string;
  readonly owner: string;
  readonly name: string;
  readonly private: boolean;
  readonly archived: boolean;
}

export interface GithubAppInstallations {
  /** The page that installs the app, carrying the signed state back to the callback. */
  installUrl(state: string): string;
  /**
   * Exchange the code GitHub sent back with the person, and look for the installation among the
   * installations that person's account can see. The installation id alone proves nothing: it
   * arrives in a query string.
   *
   * Throws `ForgeRequestError` when GitHub cannot be asked, and `ForgeConfigurationError` when
   * GitHub refuses the App's own client credentials or callback URL.
   */
  verifyUser(input: { installationId: string; userCode: string }): Promise<InstallationClaim>;
  /** Every repository the installation can see. Throws `ForgeRequestError` on a failed request. */
  repositories(installationId: string): Promise<InstallationRepository[]>;
}

const FORGE = 'github';
const WEB_URL = 'https://github.com';
const API_URL = 'https://api.github.com';
const API_HEADERS = {
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
};
const NOT_VERIFIED: InstallationClaim = { _tag: 'NotVerified' };
const INSTALLATION_ID = /^\d{1,20}$/;
const ACCESS_TOKENS_PATH = /^\/app\/installations\/\d+\/access_tokens$/;

/**
 * OAuth errors that say the App itself is misconfigured, not that this person's code is wrong.
 * Every user would fail the same way, so they are raised to the operator instead of `NotVerified`.
 */
const CONFIGURATION_ERRORS: ReadonlyMap<string, string> = new Map([
  ['incorrect_client_credentials', 'GitHub refused the App client id or client secret'],
  ['redirect_uri_mismatch', 'GitHub refused the App callback URL'],
]);

/**
 * The GitHub App side of connecting an Organization: the install page, the proof that a person
 * controls an installation, and the repositories it can see.
 *
 * Nothing touches the network until a method is called. Every failure is a redacted
 * `ForgeRequestError`, checked against the client secret, the private key, the code and the token.
 */
export function githubAppInstallations(
  options: GithubAppInstallationsOptions,
): GithubAppInstallations {
  for (const field of ['appId', 'privateKey', 'clientId', 'clientSecret', 'slug'] as const) {
    if (options[field].trim().length === 0)
      throw new ForgeConfigurationError(FORGE, `the GitHub App ${field} is empty`);
  }
  const { fetch } = options;
  const appSecrets = [options.clientSecret, options.privateKey];
  /**
   * The App secrets plus every installation token the provider minted. `forges` mints and caches
   * those tokens itself, so they are read off the token responses as they pass, and `guarded`
   * reads this array when it redacts, after the token arrived.
   */
  const installationSecrets = [...appSecrets];
  let app: ForgeProvider | undefined;
  const appProvider = (): ForgeProvider => {
    app ??= connectionFactory(
      {
        kind: FORGE,
        instance: 'github.com',
        auth: { type: 'app', appId: options.appId, privateKey: options.privateKey },
      },
      recordInstallationTokens(fetch ?? globalFetch, installationSecrets),
    ).create();
    return app;
  };

  return {
    installUrl(state) {
      const url = new URL(`/apps/${encodeURIComponent(options.slug)}/installations/new`, WEB_URL);
      url.searchParams.set('state', state);
      return url.toString();
    },

    async verifyUser({ installationId, userCode }) {
      if (!INSTALLATION_ID.test(installationId) || userCode.length === 0) return NOT_VERIFIED;
      const exchangeSecrets = [...appSecrets, userCode];
      const token = await guarded(FORGE, exchangeSecrets, 'code exchange', () =>
        exchangeCode(options, userCode, fetch),
      );
      if (token === undefined) return NOT_VERIFIED;
      const account = await guarded(FORGE, [...exchangeSecrets, token], 'installation check', () =>
        findInstallation(token, installationId, fetch),
      );
      return account === undefined ? NOT_VERIFIED : { _tag: 'Verified', account };
    },

    async repositories(installationId) {
      if (!INSTALLATION_ID.test(installationId))
        throw new ForgeConfigurationError(FORGE, 'an installation id is a number');
      return guarded(FORGE, installationSecrets, 'installation repositories', async () => {
        const repositories: InstallationRepository[] = [];
        for await (const repo of appProvider().installations.repos(installationId)) {
          // `externalId` is optional in forges 0.1; a repository without one cannot be selected.
          if (repo.ref.externalId === undefined) continue;
          repositories.push({
            externalId: repo.ref.externalId,
            owner: repo.ref.owner,
            name: repo.ref.name,
            private: repo.visibility !== 'public',
            archived: repo.isArchived,
          });
        }
        return repositories;
      });
    },
  };
}

/** The user token for the code, or undefined when GitHub refuses the code. */
async function exchangeCode(
  options: GithubAppInstallationsOptions,
  code: string,
  fetch: FetchLike | undefined,
): Promise<string | undefined> {
  const web = createFetcher({ baseUrl: WEB_URL, ...(fetch === undefined ? {} : { fetch }) });
  // GitHub answers a refused code with 200, an `error` field and no token, so the body decides.
  const { data } = await web.json<unknown>('/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json' },
    json: { client_id: options.clientId, client_secret: options.clientSecret, code },
  });
  if (!isRecord(data)) return undefined;
  const configuration =
    typeof data.error === 'string' ? CONFIGURATION_ERRORS.get(data.error) : undefined;
  if (configuration !== undefined) throw new ForgeConfigurationError(FORGE, configuration);
  const token = data.access_token;
  return typeof token === 'string' && token.length > 0 ? token : undefined;
}

/** The account of the installation, when the user's token can see it on any page. */
async function findInstallation(
  token: string,
  installationId: string,
  fetch: FetchLike | undefined,
): Promise<InstalledAccount | undefined> {
  const api = createFetcher({
    baseUrl: API_URL,
    headers: API_HEADERS,
    authHeaders: () => ({ authorization: `Bearer ${token}` }),
    ...(fetch === undefined ? {} : { fetch }),
  });
  const pages = api.items<unknown>('/user/installations', {
    query: { per_page: 100 },
    select: (body, next) => ({
      items: isRecord(body) && Array.isArray(body.installations) ? body.installations : [],
      ...(next === undefined ? {} : { next }),
    }),
  });
  for await (const raw of pages) {
    if (!isRecord(raw) || String(raw.id) !== installationId) continue;
    return parseAccount(raw.account);
  }
  return undefined;
}

const globalFetch: FetchLike = (input, init) => globalThis.fetch(input, init);

/** A `fetch` that adds each installation token GitHub mints to `tokens`, for redaction. */
function recordInstallationTokens(fetch: FetchLike, tokens: string[]): FetchLike {
  return async (input, init) => {
    const response = await fetch(input, init);
    if (!response.ok || !ACCESS_TOKENS_PATH.test(new URL(input).pathname)) return response;
    const body = parseJson(await response.clone().text());
    if (isRecord(body) && typeof body.token === 'string' && body.token.length > 0)
      tokens.push(body.token);
    return response;
  };
}

/** The parsed body, or undefined for one that is not JSON; `forges` reports that one itself. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function parseAccount(raw: unknown): InstalledAccount | undefined {
  if (!isRecord(raw)) return undefined;
  const { login, type } = raw;
  if (typeof login !== 'string' || login.length === 0 || typeof type !== 'string') return undefined;
  return { login, type };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
