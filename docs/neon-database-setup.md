# NeonDB PostgreSQL Setup

This application uses **NeonDB PostgreSQL** as the exclusive database provider.

## Required Environment Variables

```env
DATABASE_URL=postgresql://user:password@host/database?sslmode=require
DIRECT_URL=postgresql://user:password@host/database?sslmode=require
```

- `DATABASE_URL` — Pooled connection URL for runtime queries (use Neon's pooled endpoint)
- `DIRECT_URL` — Direct connection URL for Prisma migrations (use Neon's direct endpoint)

## Prisma Commands

```bash
# Generate Prisma client
npx prisma generate

# Validate schema
npx prisma validate

# Format schema
npx prisma format
```

## Migration Workflow

### Creating a new migration

```bash
# 1. Edit prisma/schema.prisma with your model changes

# 2. Create migration (uses DIRECT_URL)
npx prisma migrate dev --name describe_your_change

# 3. Review the generated SQL in prisma/migrations/
```

### Applying migrations in production

```bash
# Uses the connection defined in prisma.config.js
npx prisma migrate deploy
```

## Isolated Test Branch

For integration tests that require a real database:

1. Create a Neon branch from the dashboard
2. Copy the branch connection string
3. Set `DATABASE_URL` and `DIRECT_URL` to the test branch
4. Run tests with `npm test -- --run`

## Production Safety Rules

- Never run `prisma migrate reset` against production
- Never run `prisma db push --force-reset` against production
- Always use `prisma migrate deploy` for production migrations
- Never commit database credentials
- Never print complete database URLs in logs or output

## Required Variables Summary

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Runtime queries (Neon pooled) |
| `DIRECT_URL` | No | Migrations (Neon direct) |
| `NEXTAUTH_SECRET` | Yes (production) | Auth session encryption |
| `NEXTAUTH_URL` | No | Auth callback URL |
| `NODE_ENV` | No | Environment mode |

## No SQLite

This application does NOT support SQLite. There are no SQLite adapters, no file-based databases, and no local database fallbacks. If `DATABASE_URL` is missing or not a PostgreSQL URL, the application will fail with a clear error.
