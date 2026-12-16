export function resolveDatabaseCredentials(
  env: NodeJS.ProcessEnv = process.env,
): { username: string; password: string } {
  const isProduction = env.NODE_ENV === 'production';
  const rawUser = String(env.DB_USER ?? '').trim();
  const rawPassword = String(env.DB_PASSWORD ?? '').trim();

  if (isProduction && !rawPassword) {
    throw new Error(
      'DB_PASSWORD environment variable is required when NODE_ENV=production',
    );
  }
  if (isProduction && !rawUser) {
    throw new Error(
      'DB_USER environment variable is required when NODE_ENV=production',
    );
  }

  return {
    username: rawUser || 'skylux',
    password: rawPassword || 'skylux_local_password',
  };
}
