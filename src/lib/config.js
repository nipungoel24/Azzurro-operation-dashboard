/**
 * Central database configuration validation.
 * This module is imported early to fail fast when DATABASE_URL is missing or invalid.
 */
export function validateDatabaseConfig() {
  const dbUrl = process.env.DATABASE_URL;

  if (!dbUrl) {
    throw new Error(
      'DATABASE_URL is required and must point to NeonDB PostgreSQL.'
    );
  }

  if (
    !dbUrl.startsWith('postgresql://') &&
    !dbUrl.startsWith('postgres://')
  ) {
    throw new Error(
      'DATABASE_URL must be a PostgreSQL connection string. SQLite and local databases are not supported.'
    );
  }

  if (dbUrl.toLowerCase().includes('localhost') || dbUrl.includes('127.0.0.1')) {
    console.warn(
      '[Config] DATABASE_URL appears to point to a local database. Production deployments must use NeonDB PostgreSQL.'
    );
  }

  // Never print the full URL
  const masked = dbUrl.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@');
  console.log(`[Config] Database: PostgreSQL (${masked.split('/')[2]?.split('?')[0] || 'unknown'})`);
}

export function validateAuthConfig() {
  if (!process.env.NEXTAUTH_SECRET) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('NEXTAUTH_SECRET is required in production. No default fallback is provided.');
    }
    console.warn('[Config] NEXTAUTH_SECRET is not set. Authentication will fail in production.');
  }
}
