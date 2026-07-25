# Azzurro Operations Dashboard — Deployment Guide

## Database (NeonDB PostgreSQL)

The application uses **NeonDB** as the exclusive database provider. No local, Vultr, or SQLite databases are supported.

- `DATABASE_URL` must be a `postgresql://` connection string pointing to NeonDB.
- `DIRECT_URL` must also point to NeonDB (for Prisma migrations).
- Apply migrations with: `npx prisma migrate deploy`
- Never run `prisma migrate reset` or `prisma db push --force-reset` against production.

## Pre-Deployment Checklist

1. Set `DATABASE_URL` and `DIRECT_URL` to your NeonDB connection strings.
2. Copy `.env.example` to `.env` and fill in all values.
3. Verify Node.js >= 18 is installed.

## Environment Variables Required

```bash
# Database — NeonDB PostgreSQL (required)
DATABASE_URL=postgresql://USER:PASSWORD@NEON_POOLED_HOST/DATABASE?sslmode=require
DIRECT_URL=postgresql://USER:PASSWORD@NEON_DIRECT_HOST/DATABASE?sslmode=require

# NextAuth (required in production)
NEXTAUTH_SECRET=<generate-random-64-char-string>
NEXTAUTH_URL=http://localhost:3000

# AI Provider
DEEPSEEK_API_KEY=sk-...

# Cloudbeds (5 properties)
CB_KEY_DARLING=...
CB_KEY_CENTRAL=...
CB_KEY_SURRY=...
CB_KEY_POTTS=...
CB_KEY_PYRMONT=...

# Optional — Property Secrets Encryption
PROPERTY_SECRETS_ENCRYPTION_KEY=<generate-random-32-char-string>
```

## Deployment Commands

### 1. Build

```bash
npm ci
npx prisma generate
npm run build
```

### 2. Database Migration

```bash
npx prisma migrate deploy
```

### 3. Seed Default Data

```bash
node prisma/seed.js
```

### 4. Import Property Inventory

```bash
node scripts/import-inventory.js
```

### 5. Start with PM2

```bash
npm install -g pm2

cat > ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'azzurro-ops-dashboard',
    script: 'node_modules/.bin/next',
    args: 'start -p 3000',
    env: {
      NODE_ENV: 'production',
    },
    autorestart: true,
    max_memory_restart: '1G',
    instances: 1,
    exec_mode: 'fork',
  }]
};
EOF

pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

### 6. Nginx Reverse Proxy

```nginx
server {
    listen 80;
    server_name operations.azzurrohotels.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    client_max_body_size 10m;
}
```

### 7. Scheduler (Cron Jobs)

```cron
# Check overdue tasks every hour
0 * * * * curl -X POST http://localhost:3000/api/scheduled-tasks/check-overdue

# Detect missing updates at 4 PM Sydney time
0 6 * * * curl http://localhost:3000/api/scheduled-tasks/missing-updates?cutoff=16:00

# Cloudbeds sync every 30 minutes (during business hours)
*/30 0-12 * * * curl -X POST http://localhost:3000/api/empty-rooms/sync
```

## Rollback Procedure

### Application Rollback

```bash
cd ~/operation-dashboard
git checkout <previous-stable-commit>
npm ci --production
npm run build
pm2 restart azzurro-ops-dashboard
```

### Database Rollback

```bash
# Restore database from backup
psql $DATABASE_URL < backup_before_migration.sql

# Re-deploy previous version
git checkout <previous-commit>
npm ci
npx prisma generate
npx prisma migrate deploy
pm2 restart azzurro-ops-dashboard
```

## Monitoring

```bash
pm2 monit              # Real-time CPU/memory
pm2 logs --lines 100   # View logs
curl http://localhost:3000/api/health  # Health check
```
