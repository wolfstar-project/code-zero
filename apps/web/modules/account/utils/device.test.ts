import { describe, expect, it } from 'vitest';

import { deviceParts, hasTwoFactor, totpSecret } from './device.js';

describe('deviceParts', () => {
  it.each<[string, { browser: string | null; system: string | null }]>([
    [
      'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36',
      { browser: 'Chrome', system: 'Linux' },
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Firefox/133.0',
      { browser: 'Firefox', system: 'macOS' },
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36 Edg/130.0',
      { browser: 'Edge', system: 'Windows' },
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1',
      { browser: 'Safari', system: 'iOS' },
    ],
    [
      'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36',
      { browser: 'Chrome', system: 'Android' },
    ],
  ])('names %s', (userAgent, parts) => {
    expect(deviceParts(userAgent)).toEqual(parts);
  });

  it('names a browser or a system alone, so the caller adds no connecting word', () => {
    expect(deviceParts('Mozilla/5.0 Firefox/133.0')).toEqual({ browser: 'Firefox', system: null });
    expect(deviceParts('Dalvik/2.1 (Linux; Android 14)')).toEqual({
      browser: null,
      system: 'Android',
    });
  });

  it.each([null, undefined, '', 'curl/8.0'])('answers null for %j', (userAgent) => {
    expect(deviceParts(userAgent)).toBeNull();
  });
});

describe('totpSecret', () => {
  it('reads the key of an authenticator URI', () => {
    expect(
      totpSecret('otpauth://totp/Code%20Zero:ada@example.test?secret=JBSWY3DP&issuer=Code'),
    ).toBe('JBSWY3DP');
  });

  it.each(['otpauth://totp/Code%20Zero:ada@example.test', 'not a uri', ''])(
    'answers null for %j',
    (uri) => {
      expect(totpSecret(uri)).toBeNull();
    },
  );
});

describe('hasTwoFactor', () => {
  it('is true only for a user whose twoFactorEnabled is true', () => {
    expect(hasTwoFactor({ twoFactorEnabled: true })).toBe(true);
  });

  it.each([null, undefined, {}, { twoFactorEnabled: false }, { twoFactorEnabled: 'true' }])(
    'is false for %j',
    (user) => {
      expect(hasTwoFactor(user)).toBe(false);
    },
  );
});
