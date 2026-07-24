@AGENTS.md

# Azzurro Hotel Operations Dashboard

## Tech Stack
- Framework: Next.js 16 (App Router)
- UI: React 19, Tailwind CSS v4, Material Symbols icons
- Database: PostgreSQL (NeonDB)
- ORM: Prisma 7
- Auth: NextAuth v4 (Credentials based)
- External APIs: Cloudbeds API (occupancy), DeepSeek API (chatbot)
- Process Manager: PM2

## Deployment
- VPS: 45.76.122.112, deployed at /opt/operations-dashboard
- Deploy: git pull -> npm install -> npx prisma generate -> npm run build -> pm2 reload operations-dashboard
- Vercel: https://azzurro-operation-dashboard.vercel.app
- Repo: https://github.com/pranavcl/operations-dashboard

## Core System Rules
1. Cloudbeds is the read-only source of truth for occupancy data
2. Scheduling engine uses deterministic keys (category:property:facility:date:shift) to prevent duplicates
3. Every state change must pass through services/audit.js -- never bypass audit logging
4. Chatbot (DeepSeek) actions are Zod-validated JSON only; dangerous actions require confirmation flag

## Key Modules
- services/cloudbeds.js -- Cloudbeds occupancy polling with retry/backoff
- services/scheduling.js -- Automated task generation (bathrooms, vents, daily, empty rooms)
- services/audit.js + revert.js -- Immutable change tracking with before/after JSON snapshots and rollback
- services/chatbot.js -- DeepSeek-powered operations assistant with strict Zod action validation
- services/facilities.js -- Property/facility inventory CRUD
- services/handoffs.js -- Shift handoff creation + acknowledgement

## Data Flow
1. Cloudbeds API -> fetch empty rooms and occupancy percentages
2. Scheduling Engine -> auto-generate tasks based on empty rooms + facility inventory
3. Staff executes tasks via ScheduleView (list + calendar)
4. AuditLog captures every change with before/after state for revert capability
