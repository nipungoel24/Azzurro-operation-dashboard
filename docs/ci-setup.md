# CI Setup

The CI workflow runs on GitHub Actions when:

- Pull requests are opened against `main` or `integration/*` branches
- Pushes are made to `main` or `integration/*` branches
- Manually triggered via `workflow_dispatch`

## Workflow File

`.github/workflows/ci.yml`

## Stages

| Stage | Description |
|---|---|
| Checkout | Clone repository |
| Node.js setup | Node 20 with npm cache |
| Install | `npm ci` |
| Prisma validate | `npx prisma validate` |
| Prisma generate | `npx prisma generate` |
| Lint | `npm run lint` |
| Unit tests | `npm test -- --run` |
| Build | `npm run build` |

## Required GitHub Secrets

| Secret | Purpose | Example |
|---|---|---|
| `DATABASE_URL` | Prisma generate requires a valid PostgreSQL URL (build-only, does not connect) | `postgresql://ci:ci@localhost:5432/ci?schema=public` |

## What CI Does NOT Do

- Does NOT deploy to any server
- Does NOT connect to NeonDB production
- Does NOT run destructive migrations
- Does NOT use SSH, PM2, or Vultr
- Does NOT run browser/E2E tests

## Vercel Deployment

Vercel deployment is handled separately by the Vercel Git integration. The `vercel.json` is configured to:

```json
{
  "framework": "nextjs",
  "buildCommand": "npx prisma generate && next build",
  "installCommand": "npm install",
  "outputDirectory": ".next"
}
```

Vercel automatically deploys on pushes to the connected branch.

## Running CI Locally

```bash
npm ci
npx prisma validate
npx prisma generate
npm run lint
npm test -- --run
npm run build
```
