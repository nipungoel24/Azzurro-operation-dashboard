@AGENTS.md

# Azzurro Hotel Operations Dashboard

## Tech Stack
- Framework: Next.js (App Router)
- UI: React, Tailwind CSS (v4)
- Database: PostgreSQL (hosted on NeonDB)
- ORM: Prisma 7
- Auth: NextAuth v4 (Credentials)
- External APIs: Cloudbeds API, DeepSeek API
- Process Manager: PM2 (VPS)

## Deployment
- VPS: 45.76.122.112 at /opt/operations-dashboard
- Deploy workflow: git pull -> npm run build -> pm2 reload operations-dashboard
- Vercel: https://azzurro-operation-dashboard.vercel.app

## Core System Rules
1. Cloudbeds is read-only source of truth for occupancy - never write back
2. Scheduling engine uses deterministic keys to prevent duplicates (category:property:facility:date:shift)
3. Every state change must go through audit.js - never bypass
4. Chatbot actions are Zod-validated JSON only, no raw queries, dangerous actions require confirmation

## Key Modules
- services/cloudbeds.js - Cloudbeds occupancy polling
- services/scheduling.js - Automated task generation with idempotency
- services/audit.js + revert.js - Immutable change tracking and rollback
- services/chatbot.js - DeepSeek-powered natural language operations assistant
- services/facilities.js - Property and facility inventory management
- services/handoffs.js - Shift handoff system

## Data Flow
1. Cloudbeds API -> fetch empty rooms/occupancy
2. Scheduling Engine -> generate tasks based on empty rooms + facility inventory
3. Staff -> execute tasks via SprintBoard/ScheduleView
4. AuditLog -> captures all state changes with before/after snapshots
