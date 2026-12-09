import { generateKeyPairSync } from 'node:crypto';

import type { FetchLike } from 'forges';
import { describe, expect, it } from 'vitest';

import { ForgeConfigurationError, ForgeRequestError } from './errors.js';
import { githubAppInstallations, type GithubAppInstallationsOptions } from './installations.js';

const PRIVATE_KEY = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
}).privateKey;
const CLIENT_SECRET = 'client-secret-4f1d9a7c2b';
const USER_TOKEN = 'ghu_usertoken8c3e5a1f';

const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const INSTALLATIONS_URL = 'https://api.github.com/user/installations?per_page=100';
const MEMBERSHIP_URL = 'https://api.github.com/user/memberships/orgs/acme';
const USER_URL = 'https://api.github.com/user';

const adminMembership: Route = () => json({ state: 'active', role: 'admin' });

interface RecordedRequest {
  method: string;
  url: string;
  headers: Headers;
  body: string;
}

type Route = (request: RecordedRequest) => Response | Promise<Response>;

const NO_INSTALLATION_ID = /installation id/;
const NAMES_CLIENT_SECRET = /clientSecret/;

function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'content-type': 'application/json', ...init.headers },
  });
}

const unreachable: FetchLike = () => Promise.reject(new TypeError('fetch failed'));

/** A `fetch` that answers from a route table keyed by `METHOD url`, and records each request. */
function recordingFetch(routes: Record<string, Route>): {
  fetch: FetchLike;
  requests: RecordedRequest[];
} {
  const requests: RecordedRequest[] = [];
  const fetch: FetchLike = async (url, init) => {
    const request = {
      method: init?.method ?? 'GET',
      url,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? init.body : '',
    };
    requests.push(request);
    const route = routes[`${request.method} ${url}`];
    if (!route) return json({ message: 'Not Found' }, { status: 404 });
    return route(request);
  };
  return { fetch, requests };
}

function installations(fetch?: FetchLike, overrides: Partial<GithubAppInstallationsOptions> = {}) {
  return githubAppInstallations({
    appId: '1001',
    privateKey: PRIVATE_KEY,
    clientId: 'Iv1.client',
    clientSecret: CLIENT_SECRET,
    slug: 'code-zero',
    ...(fetch === undefined ? {} : { fetch }),
    ...overrides,
  });
}

const exchange: Route = () => json({ access_token: USER_TOKEN, token_type: 'bearer' });

describe('githubAppInstallations', () => {
  it('sends the person to the app install page with the state', () => {
    expect(installations().installUrl('s.t')).toBe(
      'https://github.com/apps/code-zero/installations/new?state=s.t',
    );
  });

  it('verifies an installation the user can see', async () => {
    const { fetch, requests } = recordingFetch({
      [`POST ${TOKEN_URL}`]: exchange,
      [`GET ${INSTALLATIONS_URL}`]: () =>
        json({
          total_count: 1,
          installations: [{ id: 42, account: { login: 'acme', type: 'Organization' } }],
        }),
      [`GET ${MEMBERSHIP_URL}`]: adminMembership,
    });

    expect(await installations(fetch).verifyUser({ installationId: '42', userCode: 'c' })).toEqual({
      _tag: 'Verified',
      account: { login: 'acme', type: 'Organization' },
    });

    const [tokenRequest, listRequest] = requests;
    expect(tokenRequest?.headers.get('accept')).toBe('application/json');
    expect(JSON.parse(tokenRequest?.body ?? '{}')).toEqual({
      client_id: 'Iv1.client',
      client_secret: CLIENT_SECRET,
      code: 'c',
    });
    expect(listRequest?.headers.get('authorization')).toBe(`Bearer ${USER_TOKEN}`);
  });

  it('does not verify an id missing from every page of the user installations', async () => {
    const second = `${INSTALLATIONS_URL}&page=2`;
    const { fetch, requests } = recordingFetch({
      [`POST ${TOKEN_URL}`]: exchange,
      [`GET ${INSTALLATIONS_URL}`]: () =>
        json(
          { installations: [{ id: 7, account: { login: 'other', type: 'User' } }] },
          { headers: { link: `<${second}>; rel="next", <${second}>; rel="last"` } },
        ),
      [`GET ${second}`]: () =>
        json({ installations: [{ id: 8, account: { login: 'third', type: 'Organization' } }] }),
    });

    expect(await installations(fetch).verifyUser({ installationId: '42', userCode: 'c' })).toEqual({
      _tag: 'NotVerified',
    });
    expect(requests.map((request) => request.url)).toEqual([TOKEN_URL, INSTALLATIONS_URL, second]);
  });

  it('verifies an id found on a later page', async () => {
    const second = `${INSTALLATIONS_URL}&page=2`;
    const { fetch } = recordingFetch({
      [`POST ${TOKEN_URL}`]: exchange,
      [`GET ${INSTALLATIONS_URL}`]: () =>
        json(
          { installations: [{ id: 7, account: { login: 'other', type: 'User' } }] },
          { headers: { link: `<${second}>; rel="next"` } },
        ),
      [`GET ${second}`]: () =>
        json({ installations: [{ id: 42, account: { login: 'acme', type: 'Organization' } }] }),
      [`GET ${MEMBERSHIP_URL}`]: adminMembership,
    });

    expect(await installations(fetch).verifyUser({ installationId: '42', userCode: 'c' })).toEqual({
      _tag: 'Verified',
      account: { login: 'acme', type: 'Organization' },
    });
  });

  describe('installation ownership', () => {
    const listing =
      (account: { login: string; type: string }): Route =>
      () =>
        json({ installations: [{ id: 42, account }] });
    const claim = (fetch: FetchLike) =>
      installations(fetch).verifyUser({ installationId: '42', userCode: 'c' });
    const organization = { login: 'acme', type: 'Organization' };

    it('refuses an Organization installation the user reaches only as a plain member', async () => {
      const { fetch, requests } = recordingFetch({
        [`POST ${TOKEN_URL}`]: exchange,
        [`GET ${INSTALLATIONS_URL}`]: listing(organization),
        [`GET ${MEMBERSHIP_URL}`]: () => json({ state: 'active', role: 'member' }),
      });

      expect(await claim(fetch)).toEqual({ _tag: 'NotVerified' });
      expect(requests.at(-1)?.headers.get('authorization')).toBe(`Bearer ${USER_TOKEN}`);
    });

    it('refuses an Organization admin whose membership is still pending', async () => {
      const { fetch } = recordingFetch({
        [`POST ${TOKEN_URL}`]: exchange,
        [`GET ${INSTALLATIONS_URL}`]: listing(organization),
        [`GET ${MEMBERSHIP_URL}`]: () => json({ state: 'pending', role: 'admin' }),
      });

      expect(await claim(fetch)).toEqual({ _tag: 'NotVerified' });
    });

    it('refuses an Organization installation when GitHub hides the membership', async () => {
      const { fetch } = recordingFetch({
        [`POST ${TOKEN_URL}`]: exchange,
        [`GET ${INSTALLATIONS_URL}`]: listing(organization),
        [`GET ${MEMBERSHIP_URL}`]: () => json({ message: 'Not Found' }, { status: 404 }),
      });

      expect(await claim(fetch)).toEqual({ _tag: 'NotVerified' });
    });

    it('reports a missing Members permission as a configuration error', async () => {
      const { fetch } = recordingFetch({
        [`POST ${TOKEN_URL}`]: exchange,
        [`GET ${INSTALLATIONS_URL}`]: listing(organization),
        [`GET ${MEMBERSHIP_URL}`]: () =>
          json({ message: 'Resource not accessible by integration' }, { status: 403 }),
      });

      const error = await claim(fetch).then(
        () => undefined,
        (caught: unknown) => caught,
      );

      expect(error).toBeInstanceOf(ForgeConfigurationError);
      expect(String(error)).not.toContain(USER_TOKEN);
    });

    it('accepts an Organization installation for an active admin', async () => {
      const { fetch } = recordingFetch({
        [`POST ${TOKEN_URL}`]: exchange,
        [`GET ${INSTALLATIONS_URL}`]: listing(organization),
        [`GET ${MEMBERSHIP_URL}`]: adminMembership,
      });

      expect(await claim(fetch)).toEqual({ _tag: 'Verified', account: organization });
    });

    it('accepts a User installation that belongs to the token owner', async () => {
      const { fetch } = recordingFetch({
        [`POST ${TOKEN_URL}`]: exchange,
        [`GET ${INSTALLATIONS_URL}`]: listing({ login: 'Octo', type: 'User' }),
        [`GET ${USER_URL}`]: () => json({ login: 'octo', id: 5 }),
      });

      expect(await claim(fetch)).toEqual({
        _tag: 'Verified',
        account: { login: 'Octo', type: 'User' },
      });
    });

    it('refuses a User installation that belongs to someone else', async () => {
      const { fetch } = recordingFetch({
        [`POST ${TOKEN_URL}`]: exchange,
        [`GET ${INSTALLATIONS_URL}`]: listing({ login: 'victim', type: 'User' }),
        [`GET ${USER_URL}`]: () => json({ login: 'octo', id: 5 }),
      });

      expect(await claim(fetch)).toEqual({ _tag: 'NotVerified' });
    });

    it('refuses an installation on an account type it does not know', async () => {
      const { fetch } = recordingFetch({
        [`POST ${TOKEN_URL}`]: exchange,
        [`GET ${INSTALLATIONS_URL}`]: listing({ login: 'bot', type: 'Bot' }),
      });

      expect(await claim(fetch)).toEqual({ _tag: 'NotVerified' });
    });
  });

  it('does not verify when GitHub refuses the code', async () => {
    const { fetch, requests } = recordingFetch({
      [`POST ${TOKEN_URL}`]: () =>
        json({ error: 'bad_verification_code', error_description: 'The code is incorrect.' }),
    });

    expect(await installations(fetch).verifyUser({ installationId: '42', userCode: 'c' })).toEqual({
      _tag: 'NotVerified',
    });
    expect(requests).toHaveLength(1);
  });

  it('throws a configuration error when GitHub refuses the App client credentials', async () => {
    const { fetch } = recordingFetch({
      [`POST ${TOKEN_URL}`]: () =>
        json({
          error: 'incorrect_client_credentials',
          error_description: 'The client_id and/or client_secret passed are incorrect.',
        }),
    });

    const error = await installations(fetch)
      .verifyUser({ installationId: '42', userCode: 'c' })
      .then(
        () => undefined,
        (caught: unknown) => caught,
      );

    expect(error).toBeInstanceOf(ForgeConfigurationError);
    expect(String(error)).not.toContain(CLIENT_SECRET);
  });

  it('does not verify an installation id that is not a number, without asking GitHub', async () => {
    const { fetch, requests } = recordingFetch({});

    expect(
      await installations(fetch).verifyUser({ installationId: '42/../1', userCode: 'c' }),
    ).toEqual({ _tag: 'NotVerified' });
    expect(requests).toHaveLength(0);
  });

  it('throws ForgeRequestError when GitHub cannot be reached', async () => {
    await expect(
      installations(unreachable).verifyUser({ installationId: '42', userCode: 'c' }),
    ).rejects.toBeInstanceOf(ForgeRequestError);

    const { fetch } = recordingFetch({
      [`POST ${TOKEN_URL}`]: exchange,
      [`GET ${INSTALLATIONS_URL}`]: () => json({ message: 'Server Error' }, { status: 500 }),
    });
    await expect(
      installations(fetch).verifyUser({ installationId: '42', userCode: 'c' }),
    ).rejects.toMatchObject({ name: 'ForgeRequestError', status: 500 });
  });

  it('lists the repositories of an installation with their GitHub ids', async () => {
    const { fetch, requests } = recordingFetch({
      'POST https://api.github.com/app/installations/42/access_tokens': () =>
        json({ token: 'ghs_installation', expires_at: '2099-01-01T00:00:00Z' }, { status: 201 }),
      'GET https://api.github.com/installation/repositories': () =>
        json({
          total_count: 1,
          repositories: [
            {
              id: 7,
              name: 'app',
              full_name: 'acme/app',
              owner: { login: 'acme', id: 1, type: 'Organization' },
              private: true,
              archived: false,
            },
          ],
        }),
    });

    expect(await installations(fetch).repositories('42')).toEqual([
      { externalId: '7', owner: 'acme', name: 'app', private: true, archived: false },
    ]);
    expect(requests.at(-1)?.headers.get('authorization')).toBe('Bearer ghs_installation');
  });

  it('skips a repository that GitHub sends without an id', async () => {
    const { fetch } = recordingFetch({
      'POST https://api.github.com/app/installations/42/access_tokens': () =>
        json({ token: 'ghs_installation', expires_at: '2099-01-01T00:00:00Z' }, { status: 201 }),
      'GET https://api.github.com/installation/repositories': () =>
        json({
          repositories: [
            { name: 'ghost', full_name: 'acme/ghost', owner: { login: 'acme' }, private: false },
            {
              id: 9,
              name: 'kept',
              full_name: 'acme/kept',
              owner: { login: 'acme' },
              private: false,
              archived: true,
            },
          ],
        }),
    });

    expect(await installations(fetch).repositories('42')).toEqual([
      { externalId: '9', owner: 'acme', name: 'kept', private: false, archived: true },
    ]);
  });

  it('refuses to list the repositories of an installation id that is not a number', async () => {
    const { fetch, requests } = recordingFetch({});
    await expect(installations(fetch).repositories('42/../../user')).rejects.toThrow(
      NO_INSTALLATION_ID,
    );
    expect(requests).toHaveLength(0);
  });

  it('never puts the client secret or a user token into an error message', async () => {
    const echo = (request: RecordedRequest) =>
      json(
        { message: `echo ${request.body} ${request.headers.get('authorization') ?? ''}` },
        { status: 502 },
      );
    const refusedExchange = recordingFetch({ [`POST ${TOKEN_URL}`]: echo });
    const refusedListing = recordingFetch({
      [`POST ${TOKEN_URL}`]: exchange,
      [`GET ${INSTALLATIONS_URL}`]: echo,
    });

    for (const { fetch } of [refusedExchange, refusedListing]) {
      const error = await installations(fetch)
        .verifyUser({ installationId: '42', userCode: 'one-time-code-31' })
        .then(
          () => undefined,
          (caught: unknown) => caught,
        );
      expect(error).toBeInstanceOf(ForgeRequestError);
      const message = String(error);
      expect(message).toContain('echo');
      expect(message).not.toContain(CLIENT_SECRET);
      expect(message).not.toContain(USER_TOKEN);
      expect(message).not.toContain('one-time-code-31');
    }
  });

  it('never puts the installation token into an error message', async () => {
    const token = 'installation-token-7d2c9e1a';
    const { fetch } = recordingFetch({
      'POST https://api.github.com/app/installations/42/access_tokens': () =>
        json({ token, expires_at: '2099-01-01T00:00:00Z' }, { status: 201 }),
      'GET https://api.github.com/installation/repositories': (request) =>
        json({ message: `echo ${request.headers.get('authorization') ?? ''}` }, { status: 403 }),
    });

    const error = await installations(fetch)
      .repositories('42')
      .then(
        () => undefined,
        (caught: unknown) => caught,
      );

    expect(error).toBeInstanceOf(ForgeRequestError);
    expect(String(error)).toContain('echo');
    expect(String(error)).not.toContain(token);
  });

  it('refuses options with an empty credential, naming the field and not its value', () => {
    expect(() => installations(undefined, { clientSecret: '' })).toThrow(NAMES_CLIENT_SECRET);
  });
});
