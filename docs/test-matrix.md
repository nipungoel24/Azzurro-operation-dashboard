# Test Matrix — Azzurro Hotel Operations Dashboard

**Date:** 2026-07-25
**Test Runner:** vitest v4.1.10
**Total:** 265 tests, 14 test files

---

## Unit Tests

| Test File | Tests | Status |
|---|---|---|
| `tests/unit/application-shell.test.js` | 23 | Pass |
| `tests/unit/cloudbeds.test.js` | 29 | Pass |
| `tests/unit/baseline-infrastructure.test.js` | 17 | Pass |
| `tests/unit/permissions.test.js` | 6 | Pass |
| `tests/unit/confirmations.test.js` | 6 | Pass |
| `tests/unit/audit.test.js` | 10 | Pass |
| `tests/unit/scheduling.test.js` | 31 | Pass |
| `tests/unit/scheduleDateUtils.test.js` | 9 | Pass |
| `tests/unit/scheduleFilterUtils.test.js` | 20 | Pass |
| `tests/unit/cloudbeds-empty-rooms.test.js` | 52 | Pass |
| `tests/unit/scheduleExportUtils.test.js` | 11 | Pass |
| `tests/unit/chatbot.test.js` | 14 | Pass |
| `tests/unit/attachments.test.js` | 24 | Pass |

## Integration Tests

| Test File | Tests | Status |
|---|---|---|
| `tests/integration/chatbot.test.js` | 13 | Pass |

---

## Test Coverage by Feature

| Feature | Unit Tests | Integration Tests | Browser Tests |
|---|---|---|---|
| Sidebar navigation | application-shell.test.js | — | Not configured |
| Database config validation | baseline-infrastructure.test.js | — | — |
| NextAuth role propagation | application-shell.test.js | — | — |
| Cloudbeds parsing | cloudbeds.test.js | — | — |
| Empty-bed grouping | cloudbeds-empty-rooms.test.js | — | — |
| Task idempotency | scheduling.test.js | — | — |
| WhatsApp formatting | cloudbeds-empty-rooms.test.js | — | — |
| Schedule date handling | scheduleDateUtils.test.js | — | — |
| Export filters | scheduleFilterUtils.test.js | — | — |
| CSV injection prevention | scheduleExportUtils.test.js | — | — |
| DOCX generation | scheduleExportUtils.test.js | — | — |
| Attachment parsing | attachments.test.js | — | — |
| Confirmation security | confirmations.test.js | — | — |
| Permissions | permissions.test.js | — | — |
| Audit creation | audit.test.js | — | — |
| Chatbot actions | chatbot.test.js | chatbot.test.js | — |
| Inventory import | — | — | Not configured |

---

## Gaps

| Area | Gap |
|---|---|
| Revert operations | No dedicated revert tests |
| Tool registry | No dedicated tool-registry tests |
| Inventory import | No import script tests |
| DOCX parser | No test with real DOCX buffer |
| Browser E2E | Playwright not configured |

## Running Tests

```bash
# All tests
npm test -- --run

# Specific test file
npx vitest run tests/unit/cloudbeds-empty-rooms.test.js

# With watch mode
npm test
```
