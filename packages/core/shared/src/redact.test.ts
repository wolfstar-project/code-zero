import { describe, expect, it } from 'vitest';

import { REDACTED, redactSecrets, secretValuesFromEnvironment, truncateTail } from './redact.js';

describe('secretValuesFromEnvironment', () => {
  it('collects credential-shaped names and ignores ordinary configuration', () => {
    const values = secretValuesFromEnvironment({
      GITHUB_TOKEN: 'ghs-token-value-1234',
      OPENAI_API_KEY: 'private-api-key-value',
      CODE_ZERO_MODEL: 'gpt-5',
      SHORT_TOKEN: 'abc',
      EMPTY_SECRET: '',
    });
    expect(values).toEqual(['ghs-token-value-1234', 'private-api-key-value']);
  });
});

describe('redactSecrets', () => {
  it('substitutes known values before shorter overlapping values', () => {
    const output = redactSecrets('value=abcdefghij and abcdefgh', ['abcdefgh', 'abcdefghij']);
    expect(output).toBe(`value=${REDACTED} and ${REDACTED}`);
  });

  it('removes credential shapes that never appeared in the environment', () => {
    const output = redactSecrets(
      [
        'ghp_0123456789abcdefghijklmnopqrstuvwxyz',
        'authorization: Bearer abcdef.ghijkl',
        'GITHUB_TOKEN=super-secret-value',
        'AKIAIOSFODNN7EXAMPLE',
      ].join('\n'),
    );
    expect(output).not.toContain('ghp_0123456789');
    expect(output).not.toContain('abcdef.ghijkl');
    expect(output).not.toContain('super-secret-value');
    expect(output).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(output).toContain('GITHUB_TOKEN=[redacted]');
  });

  it('keeps prose that merely resembles a credential label', () => {
    expect(redactSecrets('monkey: banana')).toBe('monkey: banana');
    expect(redactSecrets('tokenizer: broken for empty input')).toBe(
      'tokenizer: broken for empty input',
    );
  });

  // A reviewer reads this text. A placeholder in place of code reads as a defect.
  it.each([
    'const token = session.refreshToken;',
    '+  const token = session.refreshToken;',
    'let secret: string | undefined = options.secret;',
    'const credentials = await loadCredentials(environment);',
    'const token = ready ? next.token : undefined;',
    'const authorization = request.headers.authorization;',
    'this.token = token;',
    'self.password = password',
    'The line `const token = session.refreshToken;` runs first.',
    'function resume(token: string, secret?: string): void {',
    'readonly token: string | null;',
    'if (token === null) return;',
    'if (password == undefined) return;',
    'if (token !== expected) return;',
    'tokens.map((token) => token.id)',
    'items.filter(token => token.active)',
  ])('keeps code that holds no literal value: %s', (code) => {
    expect(redactSecrets(code)).toBe(code);
  });

  // Text that only resembles code, or code that can hold the secret itself.
  it.each([
    "const token = 'hunter2';",
    'const password = "correct hunter2";',
    "const secret = decode('hunter2');",
    'const secret = `hunter2`;',
    'const token = login(password=hunter2)',
    "const token = a;password='hunter2'",
    "const token = t; // don't log password = 'hunter2'",
    'let password=hunter2',
    'var password: hunter2 mode=fast',
    'outlet abcdefghijk.db_token = hunter2',
    'this.password: hunter2 status=ok',
    'self.password=hunter2, other=1',
    'self.password = "ab\nhunter2"',
    'const credentials = {key:hunter2}',
    'password: hunter2.two',
    'password = hunter2.two',
    'export SECRET=hunter2.two',
    'PASSWORD: true!hunter2',
    'password: null$hunter2',
    'secret: string(hunter2',
    'token=stringhunter2',
    'password==hunter2',
    'authorization: Bearer hunter2',
    'authorization="$PREFIX"hunter2',
  ])('removes a value that can be a secret: %s', (text) => {
    expect(redactSecrets(text)).not.toContain('hunter2');
  });

  it('removes a known value from code that it keeps', () => {
    const output = redactSecrets('const token = read(abcdefgh);', ['abcdefgh']);
    expect(output).not.toContain('abcdefgh');
  });

  it('is idempotent so repeated reporting cannot leak on a second pass', () => {
    const once = redactSecrets('OPENAI_API_KEY=abcdefghijkl');
    expect(redactSecrets(once)).toBe(once);
  });
});

describe('truncateTail', () => {
  it('keeps the end of long output and reports what it dropped', () => {
    expect(truncateTail('abcdef', 3)).toBe('[truncated 3 characters]\ndef');
    expect(truncateTail('abc', 3)).toBe('abc');
  });
});
