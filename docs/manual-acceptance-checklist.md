# Manual Acceptance Checklist

Run the application locally and verify each item. Mark: Pass / Fail / N/A

## Prerequisites

```bash
# Start the app
npm run dev
```

## Authentication

- [ ] Login with email/password works
- [ ] Registration works
- [ ] Session persists across refresh
- [ ] Logout works

## Sidebar Navigation

- [ ] Sprint Board
- [ ] Scheduled Activities (list view)
- [ ] Scheduled Activities (calendar view)
- [ ] Empty Rooms — Live
- [ ] Facilities submenu expands/collapses
- [ ] All Facilities
- [ ] Property Overview
- [ ] Room Inventory
- [ ] Bathroom Inventory
- [ ] Review Queue
- [ ] Shift Handoffs
- [ ] Activity History
- [ ] Usage Guide
- [ ] New Task modal opens
- [ ] Dark mode toggle works
- [ ] Mobile hamburger menu works
- [ ] Mobile drawer closes on navigation
- [ ] Sidebar active state highlights correctly
- [ ] Collapsed sidebar shows icons only

## Empty Rooms & Beds

- [ ] Empty Rooms mode shows fully empty rooms
- [ ] Empty Beds mode shows bed-level data
- [ ] Click room card to expand bed details
- [ ] Property filter pills work
- [ ] Sync Now button works
- [ ] Statistics display (fully empty, empty beds, vacancies)
- [ ] No duplicate beds
- [ ] Partially empty rooms shown correctly

## Checklist

- [ ] Checklist mode visible
- [ ] Manual room addition works
- [ ] Populate from Live Data works
- [ ] All 5 checklist items toggle (AC, Pest, Clean, Light, Bunk)
- [ ] Room deletion works
- [ ] Date picker works
- [ ] Danger highlighting (AC on / Light on)

## Task Generation

- [ ] Create Daily Empty-Room Checks opens preview modal
- [ ] Preview shows planned tasks and duplicates
- [ ] Date, category, shift filters work in modal
- [ ] Generate tasks works
- [ ] Duplicate prevention works

## WhatsApp

- [ ] Prepare WhatsApp Update opens modal
- [ ] Message is editable
- [ ] Copy Message works
- [ ] Open WhatsApp works (opens wa.me link)

## Schedule Calendar

- [ ] Compact calendar on left
- [ ] Today button works
- [ ] Month navigation works
- [ ] Selecting a day shows tasks on right
- [ ] Task count dots on days
- [ ] Mobile stacked layout
- [ ] Assign Task prefills selected date

## Exports

- [ ] Copy export generates text
- [ ] DOCX export downloads valid file
- [ ] CSV export downloads UTF-8 with BOM
- [ ] Filter modal opens
- [ ] Date range filters work (today, week, month, specific, range)
- [ ] Property/category/status/shift/assignee filters
- [ ] Task count preview updates
- [ ] Multi-property export works

## AI Assistant

- [ ] Chat panel opens
- [ ] Send message and receive response
- [ ] New chat clears history
- [ ] Message timestamps visible
- [ ] Copy response button works
- [ ] Edit and resend button works
- [ ] Retry button works
- [ ] Stop generation button works
- [ ] Markdown rendering (headings, lists, tables, code)
- [ ] Confirmation card appears for dangerous actions
- [ ] Confirm/reject workflow works
- [ ] File attachment button opens file picker
- [ ] CSV upload works
- [ ] XLSX upload works
- [ ] DOCX upload works
- [ ] Drag and drop file upload
- [ ] Fullscreen mode toggle
- [ ] Mobile responsive layout
- [ ] Dark mode in chat
- [ ] Suggestions chips visible on empty state

## Property, Room, Bathroom Inventory

- [ ] Property Overview shows all 6 properties
- [ ] Room Inventory shows rooms per property
- [ ] Bathroom Inventory shows bathrooms per property
- [ ] Import dry-run output is readable

## Audit & Revert

- [ ] Activity History shows audit logs
- [ ] Audit logs filterable by type
- [ ] Revert API requires admin role (403 for non-admin)
- [ ] Revert creates new audit entry

## Shift Handoffs

- [ ] Create handoff works
- [ ] Acknowledge handoff works
- [ ] Handoffs list is filterable

---

## Smoke Test Quick Path

If time is limited, verify at minimum:

1. Login → Dashboard loads
2. Click each sidebar item → page renders
3. Empty Rooms → Sync → data appears
4. Schedule → switch to Calendar → select day
5. Chatbot → send message → response
6. Dark mode toggle
