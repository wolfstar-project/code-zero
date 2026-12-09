/** The browser and the system a user agent names, in the order a person would say them. */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(?:e|A|iOS)?\//u, 'Edge'],
  [/OPR\/|Opera/u, 'Opera'],
  [/Firefox\/|FxiOS\//u, 'Firefox'],
  [/Chrome\/|CriOS\//u, 'Chrome'],
  [/Safari\//u, 'Safari'],
];
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/Android/u, 'Android'],
  [/iPhone|iPad|iPod/u, 'iOS'],
  [/Windows/u, 'Windows'],
  [/Mac OS X|Macintosh/u, 'macOS'],
  [/CrOS/u, 'ChromeOS'],
  [/Linux|X11/u, 'Linux'],
];

/**
 * A short name for the device of a session, such as `Chrome on Linux`. Null when the user agent
 * names neither, so the caller picks the words for an unknown device.
 *
 * The user agent is client input stored with the session, so only a name from the lists above
 * reaches the page, never the raw string.
 */
export function deviceLabel(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? null;
}

/**
 * The key an authenticator app needs, read from the `otpauth://` URI the server answers with.
 * Null when the URI carries none, so the page offers no key it cannot show.
 */
export function totpSecret(uri: string): string | null {
  if (!URL.canParse(uri)) return null;
  return new URL(uri).searchParams.get('secret');
}

/**
 * Whether the signed-in user has two-factor authentication on. The server adds the field when the
 * deployment registers the plugin, so the session type does not declare it: it is read here once,
 * as unknown, and anything but `true` means off.
 */
export function hasTwoFactor(user: object | null | undefined): boolean {
  return (
    user !== null &&
    user !== undefined &&
    'twoFactorEnabled' in user &&
    user.twoFactorEnabled === true
  );
}
