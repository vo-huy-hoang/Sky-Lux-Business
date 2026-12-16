import { resolveDatabaseCredentials } from './database-credentials.util';

describe('data-source database credentials guard', () => {
  it('throws explicitly in production when DB_PASSWORD is unset or whitespace-only', () => {
    expect(() =>
      resolveDatabaseCredentials({
        NODE_ENV: 'production',
        DB_USER: 'skylux_prod',
      }),
    ).toThrow(/DB_PASSWORD/i);
    expect(() =>
      resolveDatabaseCredentials({
        NODE_ENV: 'production',
        DB_USER: 'skylux_prod',
        DB_PASSWORD: '   ',
      }),
    ).toThrow(/DB_PASSWORD/i);
    expect(() =>
      resolveDatabaseCredentials({
        NODE_ENV: 'production',
        DB_USER: '   ',
        DB_PASSWORD: 'strong-prod-secret-value',
      }),
    ).toThrow(/DB_USER/i);
  });

  it('uses explicit DB_PASSWORD in production when provided', () => {
    expect(
      resolveDatabaseCredentials({
        NODE_ENV: 'production',
        DB_USER: 'skylux_prod',
        DB_PASSWORD: 'strong-prod-secret-value',
      }),
    ).toEqual({
      username: 'skylux_prod',
      password: 'strong-prod-secret-value',
    });
  });

  it('allows local development fallback credentials when NODE_ENV is not production (including whitespace-only env)', () => {
    expect(
      resolveDatabaseCredentials({
        NODE_ENV: 'development',
      }),
    ).toEqual({
      username: 'skylux',
      password: 'skylux_local_password',
    });
    expect(
      resolveDatabaseCredentials({
        NODE_ENV: 'development',
        DB_USER: '   ',
        DB_PASSWORD: '   ',
      }),
    ).toEqual({
      username: 'skylux',
      password: 'skylux_local_password',
    });
  });
});
