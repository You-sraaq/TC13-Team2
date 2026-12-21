-- CreateTable
CREATE TABLE "AssistantSession" (
    "id" UUID NOT NULL,
    "managerId" UUID NOT NULL,
    "requestId" UUID,
    "importedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssistantSession_requestId_key" ON "AssistantSession"("requestId");

-- CreateIndex
CREATE INDEX "AssistantSession_managerId_createdAt_idx" ON "AssistantSession"("managerId", "createdAt");

-- AddForeignKey
ALTER TABLE "AssistantSession" ADD CONSTRAINT "AssistantSession_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantSession" ADD CONSTRAINT "AssistantSession_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RecruitmentRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

