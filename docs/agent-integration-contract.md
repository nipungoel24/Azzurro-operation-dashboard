# Agent Integration Contract — Azzurro Hotel Operations Dashboard

## Baseline

- **Branch:** `integration/neon-only-baseline`
- **Commit:** (see final report for exact hash)
- **Canonical Prisma schema:** `prisma/schema.prisma` (PostgreSQL only)
- **Database:** NeonDB PostgreSQL exclusively — no SQLite, no local DB, no Vultr DB

## Absolute Prohibition

**DO NOT access, inspect, connect to, or deploy to the Vultr VPS under any circumstances.**

The application uses NeonDB PostgreSQL as the only database provider. Vultr application hosting references may remain in documentation but Vultr-hosted databases must not be restored or referenced.

## Database Rules (Non-Negotiable)

- `DATABASE_URL` must be `postgresql://` or `postgres://` pointing to NeonDB
- `DIRECT_URL` must also point to NeonDB
- No `file:` URLs
- No `sqlite` provider
- No conditional provider selection
- Missing or invalid `DATABASE_URL` must fail fast with a clear error
- Server endpoints validate `DATABASE_URL` at startup
- Use `npx prisma migrate deploy` for production migrations
- Never run `prisma migrate reset` or `prisma db push --force-reset` in production

---

## 1. Valid activeView Values

The `activeView` state (managed in `src/app/page.js:224`) controls which feature component is rendered. All sidebar navigation and the floating control pill use these values.

| activeView | Feature Component | File | Agent |
|---|---|---|---|
| `board` | SprintBoard | `src/components/SprintBoard.jsx` | Agent 4 |
| `schedule` | ScheduleView | `src/components/ScheduleView.jsx` | Agent 2 |
| `empty-rooms-live` | EmptyRoomsLive | `src/components/EmptyRoomsLive.jsx` | Agent 4 |
| `facilities` | FacilityManager | `src/components/FacilityManager.jsx` | Agent 4 |
| `property-inventory` | PropertyInventory | `src/components/PropertyInventory.jsx` | Agent 4 |
| `room-inventory` | RoomInventory | `src/components/RoomInventory.jsx` | Agent 4 |
| `bathroom-inventory` | BathroomInventory | `src/components/BathroomInventory.jsx` | Agent 4 |
| `review-queue` | ReviewQueue | `src/components/ReviewQueue.jsx` | Agent 4 |
| `handoffs` | ShiftHandoffPanel | `src/components/ShiftHandoffPanel.jsx` | Agent 3 |
| `history` | ActivityHistory | `src/components/ActivityHistory.jsx` | Agent 4 |
| `guide` | GuideBook | `src/components/GuideBook.jsx` | Agent 4 |

### Active State Styling

In `Sidebar.jsx`, facility-related views share a grouped active state:
```js
const isFacilitiesActive = ['facilities', 'property-inventory', 'room-inventory', 'bathroom-inventory', 'review-queue'].includes(activeView);
```

The VIEW_CONFIG object in `page.js` (line ~27) maps every view to its eyebrow text and page title. Use this for any header rendering.

---

## 2. Feature-Module Boundaries

### Agent 1 (Application Shell — this agent)
**Owns:**
- `src/components/Sidebar.jsx` — Navigation, dark mode, mobile drawer, facility submenu
- `src/app/page.js` — Root dashboard component, view routing, VIEW_CONFIG, state orchestration
- `src/components/FloatingControlPill.jsx` — Context-sensitive floating action bar
- `src/app/api/auth/[...nextauth]/route.js` — NextAuth callbacks (JWT, session)
- `docs/agent-integration-contract.md` — This file

### Agent 2 (Schedule & Export)
**Owns:**
- `src/components/ScheduleView.jsx`
- `src/services/scheduling.js`
- `src/app/api/scheduled-tasks/` — Full subtree
- Schedule export functionality

### Agent 3 (Shift Handoffs & Chatbot)
**Owns:**
- `src/components/ShiftHandoffPanel.jsx`
- `src/components/ChatbotPanel.jsx`
- `src/services/chatbot.js`
- `src/services/handoffs.js`
- `src/app/api/handoffs/` — Full subtree
- `src/app/api/chatbot/`

### Agent 4 (Tasks, Facilities, Cloudbeds)
**Owns:**
- `src/components/SprintBoard.jsx`
- `src/components/FacilityManager.jsx`
- `src/components/EmptyRoomsLive.jsx`
- `src/components/PropertyInventory.jsx`
- `src/components/RoomInventory.jsx`
- `src/components/BathroomInventory.jsx`
- `src/components/ReviewQueue.jsx`
- `src/components/ActivityHistory.jsx`
- `src/components/GuideBook.jsx`
- All related API routes and services

---

## 3. How Feature Components Are Mounted

All feature components are rendered in `src/app/page.js` via conditional rendering:

```jsx
{activeView === "board" ? (
  <SprintBoard ... />
) : activeView === "empty-rooms-live" ? (
  <EmptyRoomsLive ... />
) : ... }
```

Components are passed state and handlers as props. They do **not** manage their own navigation or view-switching.

---

## 4. Props Contract for Feature Components

### Common Props (every component receives at minimum)
```js
{
  darkMode: boolean   // Current theme state
}
```

### View-Specific Props
| View | Additional Props |
|---|---|
| `board` | `tasks`, `statuses`, `filterProperty`, `openEditTaskModal`, `handleDeleteTask`, `handleCopyFollowUp`, `handleOpenReminderModal`, `setSelectedDetailsTask`, `handleStatusChange` |
| `empty-rooms-live` | `cachedData`, `initialLoading`, `refreshing`, `onRefresh` |
| `schedule` | `scheduleExportRef`, `assignTrigger` |
| `facilities` | (none beyond darkMode) |
| All others | (none beyond darkMode) |

Feature components that need additional state must receive it via props — do not duplicate state management from `page.js`.

---

## 5. Shared Timezone Rules

- **All dates displayed to users** must be in `Australia/Sydney` timezone (`+10` / `+11` DST).
- **Database timestamps** are stored in UTC.
- **Date strings** (e.g., `dueDate`, `scheduledStart`) are `YYYY-MM-DD` format.
- The sidebar displays live Sydney time using:
  ```js
  { timeZone: 'Australia/Sydney', ... }
  ```

---

## 6. Shared API Response Conventions

All API routes under `src/app/api/` must follow these conventions:

### Success
```json
{ "id": "...", ...entityFields }
```
or for list endpoints:
```json
[ ...items ]
```

### Error
```json
{ "error": "Human-readable message" }
```
HTTP status codes must reflect the error (400/401/403/404/500).

### Mutations
All POST/PUT/DELETE endpoints must:
1. Verify the user is authenticated
2. Verify the user has appropriate role
3. Call `createAuditLog()` from `src/services/audit.js`
4. Return the created/updated entity

---

## 7. Shared Error-Display Conventions

- Use the `showToast(msg)` function from `page.js` for transient notifications.
- Error states in components should use descriptive text, never raw error objects.
- API failures should surface a user-readable message.
- Network errors must not crash the application.

---

## 8. Cloudbeds Read-Only

The Cloudbeds integration is **read-only**. The application:
- Reads occupancy data, room statuses, and reservation data.
- Does **NOT** create, update, or delete reservations in Cloudbeds.
- Does **NOT** modify guest data or billing information.
- The sync endpoint (`/api/empty-rooms/sync`) only updates the local `EmptyRoomSnapshot` table.

---

## 9. Audit System for Mutations

All data mutations (create, update, delete) **must** use the audit system:

```js
import { createAuditLog, SOURCES } from '@/services/audit';

await createAuditLog({
  entityType: 'task' | 'scheduled_task' | 'facility' | 'handoff' | ...,
  entityId: string,
  action: 'CREATE' | 'UPDATE' | 'DELETE',
  changedByEmail: session.user.email,
  changedByName: session.user.name,
  source: SOURCES.UI,
  summary: 'Human-readable description',
  oldData: { ... },   // optional, previous state
  newData: { ... },   // optional, new state
});
```

Available `SOURCES`:
- `UI` — User action in the dashboard
- `CHATBOT` — Action from the conversational interface
- `SCHEDULER` — Automated schedule generation
- `CRON` — Background cron job
- `SYSTEM` — Internal system action
- `REVERT` — Reverting a previous change
- `CLOUDBEDS_SYNC` — Cloudbeds data synchronization

---

## 10. Authentication & Session

### Session Object Shape
```js
session.user = {
  id: string,      // Database user ID
  name: string,    // Display name
  email: string,   // Email address
  role: string,    // User role (e.g., 'administrator', 'manager', 'staff')
}
```

### Client Authentication
Use `useSession()` from `next-auth/react`:
```js
const { data: session, status } = useSession();
```

### Server Authentication
API routes must independently verify authentication. Use `getServerSession`:
```js
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

const session = await getServerSession(authOptions);
if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
```

**Do not trust client-side role checks for API authorization.** Server endpoints must check `session.user.role` independently.

---

## 11. Critical Rules (Non-Negotiable)

1. Preserve current colors, fonts, dimensions, spacing, sidebar appearance, dark mode and general UX.
2. Do not replace active-view navigation with a full redesign or router-based navigation.
3. Do not remove or break working views.
4. Never expose API keys, secrets, or credentials in code, logs, or documentation.
5. Do not modify Cloudbeds occupancy data.
6. Do not bypass authentication in any endpoint.
7. Do not bypass audit logging for any mutation.
8. Cloudbeds is read-only.
9. The application must continue to work on both Vercel and Vultr VPS for application hosting. Database is NeonDB only.
