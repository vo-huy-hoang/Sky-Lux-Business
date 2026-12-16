import { resolveAllowedOrigins } from './cors.util';

describe('cors.util', () => {
  it('fails closed (empty array) in production when CORS_ORIGINS is missing or blank', () => {
    expect(resolveAllowedOrigins(undefined, 'production')).toEqual([]);
    expect(resolveAllowedOrigins('   ', 'production')).toEqual([]);
  });

  it('defaults to local development origins in non-production when CORS_ORIGINS is omitted', () => {
    expect(resolveAllowedOrigins(undefined, 'development')).toEqual([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
  });

  it('parses valid origins and ignores malformed, null, empty, or non-HTTP(S) entries', () => {
    expect(
      resolveAllowedOrigins(
        'https://crm.skylux.vn/path, , null, file:///etc/passwd, javascript:alert(1), data:text/html,x, invalid-url, https://app.skylux.vn:8443/',
        'production',
      ),
    ).toEqual(['https://crm.skylux.vn', 'https://app.skylux.vn:8443']);
    expect(
      resolveAllowedOrigins('file:///etc/passwd, javascript:alert(1)', 'production'),
    ).toEqual([]);
  });
});
