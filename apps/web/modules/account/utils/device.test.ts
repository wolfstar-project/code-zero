import { describe, expect, it } from 'vitest';

import { deviceLabel, hasTwoFactor, totpSecret } from './device.js';

describe('deviceLabel', () => {
  it.each([
    ['Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36', 'Chrome on Linux'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Firefox/133.0', 'Firefox on macOS'],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36 Edg/130.0',
      'Edge on Windows',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1',
      'Safari on iOS',
    ],
    ['Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36', 'Chrome on Android'],
  ])('names %s', (userAgent, label) => {
    expect(deviceLabel(userAgent)).toBe(label);
  });

  it.each([null, undefined, '', 'curl/8.0'])('answers null for %j', (userAgent) => {
    expect(deviceLabel(userAgent)).toBeNull();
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
