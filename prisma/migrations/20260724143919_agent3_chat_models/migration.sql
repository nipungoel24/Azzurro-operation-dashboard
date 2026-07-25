-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'viewer'
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'To do',
    "property" TEXT NOT NULL,
    "responsible" TEXT NOT NULL,
    "dueDate" TEXT,
    "lastUpdated" TEXT,
    "recurrence" TEXT DEFAULT 'none',
    "reminderActive" BOOLEAN NOT NULL DEFAULT false,
    "reminderTime" TEXT,
    "snoozeDuration" INTEGER NOT NULL DEFAULT 10,
    "reminderTriggered" BOOLEAN NOT NULL DEFAULT false,
    "updates" JSONB,
    "created_by_email" TEXT NOT NULL,
    "updated_by_email" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL DEFAULT 'task',
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "changedByEmail" TEXT NOT NULL,
    "changedByName" TEXT,
    "actorRole" TEXT,
    "source" TEXT NOT NULL DEFAULT 'ui',
    "summary" TEXT,
    "reason" TEXT,
    "oldData" JSONB,
    "newData" JSONB,
    "correlationId" TEXT,
    "batchId" TEXT,
    "revertedAuditId" TEXT,
    "task_id" TEXT,
    "task_title" TEXT,
    "action_type" TEXT,
    "changed_by_email" TEXT,
    "old_data" JSONB,
    "new_data" JSONB,
    "timestamp" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Property" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "aliases" TEXT,
    "address" TEXT,
    "closestStations" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Australia/Sydney',
    "cloudbedsPropertyId" TEXT,
    "cloudbedsApiKey" TEXT,
    "capacity" INTEGER NOT NULL DEFAULT 0,
    "declaredBeds" INTEGER,
    "declaredRooms" INTEGER,
    "declaredBathrooms" INTEGER,
    "declaredPrivateBathrooms" INTEGER,
    "declaredSharedBathrooms" INTEGER,
    "verificationStatus" TEXT NOT NULL DEFAULT 'needs_verification',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "propertyCode" TEXT,
    "cloudbedsRoomId" TEXT,
    "roomNumber" TEXT NOT NULL,
    "normalizedRoomKey" TEXT,
    "building" TEXT,
    "floor" TEXT,
    "bedCount" INTEGER,
    "bedDescription" TEXT,
    "roomType" TEXT,
    "roomSize" TEXT,
    "bathroomArrangement" TEXT,
    "assignedBathroomId" TEXT,
    "isEnsuite" BOOLEAN NOT NULL DEFAULT false,
    "isDetachedPrivate" BOOLEAN NOT NULL DEFAULT false,
    "hasSharedBathroom" BOOLEAN NOT NULL DEFAULT false,
    "ownerOccupied" BOOLEAN NOT NULL DEFAULT false,
    "cleaningRequired" BOOLEAN NOT NULL DEFAULT true,
    "fridge" BOOLEAN NOT NULL DEFAULT false,
    "airConditioning" TEXT,
    "storage" TEXT,
    "rcdBedsidePlugs" BOOLEAN,
    "roomSetup" TEXT,
    "operationalNotes" TEXT,
    "verificationStatus" TEXT NOT NULL DEFAULT 'imported_unverified',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Facility" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "propertyCode" TEXT,
    "roomId" TEXT,
    "assignedRoomId" TEXT,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bathroomType" TEXT,
    "building" TEXT,
    "floor" TEXT,
    "floorOrArea" TEXT,
    "locationDescription" TEXT,
    "isShared" BOOLEAN NOT NULL DEFAULT false,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "isEnsuite" BOOLEAN NOT NULL DEFAULT false,
    "showerCount" INTEGER,
    "toiletCount" INTEGER,
    "cleaningRequired" BOOLEAN NOT NULL DEFAULT true,
    "ownerOccupied" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "verificationStatus" TEXT NOT NULL DEFAULT 'needs_verification',
    "lastDeepCleanedAt" DATETIME,
    "lastVentCleanedAt" DATETIME,
    "cleaningRequirements" TEXT,
    "defaultTaskFrequency" TEXT,
    "maintenanceNotes" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ScheduledTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT,
    "propertyName" TEXT,
    "facilityId" TEXT,
    "roomId" TEXT,
    "templateId" TEXT,
    "category" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "instructions" TEXT,
    "scheduledStart" TEXT,
    "scheduledEnd" TEXT,
    "shift" TEXT,
    "assigneeId" TEXT,
    "assigneeName" TEXT,
    "assignedRole" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "recurrenceReference" TEXT,
    "generatedSource" TEXT,
    "incompleteReason" TEXT,
    "completionNotes" TEXT,
    "completedAt" DATETIME,
    "createdBy" TEXT,
    "createdByName" TEXT,
    "updatedBy" TEXT,
    "updatedByName" TEXT,
    "handoffNotes" TEXT,
    "parentTaskId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "EmptyRoomSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "propertyName" TEXT NOT NULL,
    "externalRoomId" TEXT,
    "roomNumber" TEXT NOT NULL,
    "roomName" TEXT,
    "roomType" TEXT,
    "occupancyStatus" TEXT,
    "cleaningStatus" TEXT,
    "lastDeparture" DATETIME,
    "nextArrival" DATETIME,
    "deepCleanRequired" BOOLEAN NOT NULL DEFAULT false,
    "pestSprayRequired" BOOLEAN NOT NULL DEFAULT false,
    "existingTaskId" TEXT,
    "syncRunId" TEXT,
    "dataSource" TEXT NOT NULL DEFAULT 'cloudbeds',
    "syncWarning" TEXT,
    "syncedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ShiftHandoff" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT,
    "propertyName" TEXT,
    "shiftFrom" TEXT,
    "shiftTo" TEXT,
    "preparedBy" TEXT,
    "preparedByName" TEXT,
    "notes" TEXT,
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "acknowledgedBy" TEXT,
    "acknowledgedAt" DATETIME,
    "taskIds" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CloudbedsSyncRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT,
    "propertyName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',
    "roomsFound" INTEGER NOT NULL DEFAULT 0,
    "roomsUpdated" INTEGER NOT NULL DEFAULT 0,
    "errors" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME
);

-- CreateTable
CREATE TABLE "ChatConversation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "userEmail" TEXT,
    "title" TEXT,
    "messages" TEXT NOT NULL DEFAULT '[]',
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "rawJson" TEXT,
    "attachmentId" TEXT,
    "toolCallId" TEXT,
    "correlationId" TEXT,
    "errorMessage" TEXT,
    "tokenCount" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ChatConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ChatMessage_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "ChatAttachment" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChatAttachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "storageType" TEXT NOT NULL DEFAULT 'temp',
    "storageRef" TEXT,
    "extractedText" TEXT,
    "extractedMeta" TEXT,
    "previewData" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "errorMessage" TEXT,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatAttachment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ChatConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT,
    "userEmail" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',
    "modelProvider" TEXT,
    "modelId" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "errorMessage" TEXT,
    "durationMs" INTEGER,
    "correlationId" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    CONSTRAINT "AgentRun_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ChatConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentToolCall" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "toolName" TEXT NOT NULL,
    "toolParams" TEXT,
    "toolResult" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "errorMessage" TEXT,
    "audited" BOOLEAN NOT NULL DEFAULT false,
    "auditLogId" TEXT,
    "calledAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    CONSTRAINT "AgentToolCall_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AgentRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentConfirmation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT,
    "userEmail" TEXT,
    "token" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "params" TEXT NOT NULL,
    "summary" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "executedBy" TEXT,
    "executedAt" DATETIME,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgentConfirmation_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ChatConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AgentConfirmation_token_key" ON "AgentConfirmation"("token");
