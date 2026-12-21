-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('RECEIVED', 'PRESELECTED', 'ACCEPTED', 'REFUSED');

-- CreateEnum
CREATE TYPE "SuggestionStage" AS ENUM ('FIELD', 'SPECIALTY');

-- CreateEnum
CREATE TYPE "SuggestionVerdict" AS ENUM ('KEEP', 'REJECT');

-- CreateEnum
CREATE TYPE "OpinionVerdict" AS ENUM ('FAVORABLE', 'RESERVED', 'UNFAVORABLE');

-- CreateEnum
CREATE TYPE "ComplementaryReason" AS ENUM ('DISAGREEMENT', 'UNFILLED_POSTS', 'INSUFFICIENT_INFO');

-- CreateEnum
CREATE TYPE "RoundStatus" AS ENUM ('OPEN', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "FinalVerdict" AS ENUM ('ACCEPT', 'REFUSE', 'INSUFFICIENT_INFO');

-- CreateEnum
CREATE TYPE "DecisionSide" AS ENUM ('DRH', 'MANAGER');

-- CreateEnum
CREATE TYPE "InterviewType" AS ENUM ('HR', 'TECHNICAL', 'TEST', 'MANAGER');

-- CreateEnum
CREATE TYPE "InterviewStatus" AS ENUM ('PROPOSED', 'CONFIRMED', 'TO_RESCHEDULE', 'COMPLETED', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'VIEWED';
ALTER TYPE "AuditAction" ADD VALUE 'PRESELECTED';
ALTER TYPE "AuditAction" ADD VALUE 'ACCEPTED';
ALTER TYPE "AuditAction" ADD VALUE 'REOPENED';
ALTER TYPE "AuditAction" ADD VALUE 'OPINION_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE 'OPINION_GIVEN';
ALTER TYPE "AuditAction" ADD VALUE 'MEDIATED';
ALTER TYPE "AuditAction" ADD VALUE 'CONFIRMED';
ALTER TYPE "AuditAction" ADD VALUE 'RESCHEDULE_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE 'RESCHEDULED';
ALTER TYPE "AuditAction" ADD VALUE 'WITHDRAWN';
ALTER TYPE "AuditAction" ADD VALUE 'CANCELLED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditEntity" ADD VALUE 'APPLICATION';
ALTER TYPE "AuditEntity" ADD VALUE 'DOCUMENT';
ALTER TYPE "AuditEntity" ADD VALUE 'EVALUATION_GRID';
ALTER TYPE "AuditEntity" ADD VALUE 'INTERVIEW';
ALTER TYPE "AuditEntity" ADD VALUE 'EVALUATION';
ALTER TYPE "AuditEntity" ADD VALUE 'EVALUATION_ROUND';

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "requestId" UUID;

-- AlterTable
ALTER TABLE "RecruitmentRequest" ADD COLUMN     "closedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "skills" TEXT[];

-- CreateTable
CREATE TABLE "Candidate" (
    "id" UUID NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "candidateId" UUID NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'RECEIVED',
    "hiredLocationId" UUID,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "type" "DocumentType" NOT NULL,
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "isReadable" BOOLEAN NOT NULL,
    "searchText" TEXT NOT NULL,
    "indexedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreselectionSuggestion" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "stage" "SuggestionStage" NOT NULL,
    "verdict" "SuggestionVerdict" NOT NULL,
    "score" INTEGER NOT NULL,
    "reasons" TEXT NOT NULL,
    "quotes" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PreselectionSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagerOpinion" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "verdict" "OpinionVerdict",
    "comment" TEXT,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "ManagerOpinion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationGrid" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "profileId" UUID,
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvaluationGrid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Criterion" (
    "id" UUID NOT NULL,
    "gridId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "level" "SkillLevel" NOT NULL,
    "weight" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Criterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationRound" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "reason" "ComplementaryReason",
    "note" TEXT,
    "status" "RoundStatus" NOT NULL DEFAULT 'OPEN',
    "summary" TEXT,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvaluationRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoundCandidate" (
    "id" UUID NOT NULL,
    "roundId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "recommendation" "FinalVerdict",
    "recruiterComment" TEXT,
    "mediationVerdict" "FinalVerdict",
    "mediationArguments" TEXT,
    "mediatedAt" TIMESTAMP(3),

    CONSTRAINT "RoundCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalOpinion" (
    "id" UUID NOT NULL,
    "roundCandidateId" UUID NOT NULL,
    "side" "DecisionSide" NOT NULL,
    "verdict" "FinalVerdict" NOT NULL,
    "comment" TEXT NOT NULL,
    "authorId" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinalOpinion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Availability" (
    "id" UUID NOT NULL,
    "evaluatorId" UUID NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Availability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Interview" (
    "id" UUID NOT NULL,
    "roundId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "type" "InterviewType" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "place" TEXT NOT NULL,
    "preparation" TEXT,
    "suggestedQuestions" TEXT[],
    "status" "InterviewStatus" NOT NULL DEFAULT 'PROPOSED',
    "candidateNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Interview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterviewAssignment" (
    "id" UUID NOT NULL,
    "interviewId" UUID NOT NULL,
    "evaluatorId" UUID NOT NULL,
    "withdrawnAt" TIMESTAMP(3),

    CONSTRAINT "InterviewAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evaluation" (
    "id" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "comment" TEXT,
    "submittedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Score" (
    "id" UUID NOT NULL,
    "evaluationId" UUID NOT NULL,
    "criterionId" UUID NOT NULL,
    "value" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,

    CONSTRAINT "Score_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "requestId" UUID,
    "entityId" UUID,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_CriterionToEvaluationRound" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_CriterionToEvaluationRound_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_CriterionToInterviewAssignment" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_CriterionToInterviewAssignment_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "Candidate_email_key" ON "Candidate"("email");

-- CreateIndex
CREATE INDEX "Application_offerId_status_idx" ON "Application"("offerId", "status");

-- CreateIndex
CREATE INDEX "Application_candidateId_idx" ON "Application"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "Application_offerId_candidateId_key" ON "Application"("offerId", "candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "Document_storageKey_key" ON "Document"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "Document_applicationId_type_key" ON "Document"("applicationId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "PreselectionSuggestion_applicationId_stage_key" ON "PreselectionSuggestion"("applicationId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "ManagerOpinion_applicationId_key" ON "ManagerOpinion"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationGrid_requestId_key" ON "EvaluationGrid"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Criterion_gridId_name_key" ON "Criterion"("gridId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationRound_requestId_number_key" ON "EvaluationRound"("requestId", "number");

-- CreateIndex
CREATE INDEX "RoundCandidate_applicationId_idx" ON "RoundCandidate"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "RoundCandidate_roundId_applicationId_key" ON "RoundCandidate"("roundId", "applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "FinalOpinion_roundCandidateId_side_key" ON "FinalOpinion"("roundCandidateId", "side");

-- CreateIndex
CREATE INDEX "Availability_evaluatorId_startsAt_idx" ON "Availability"("evaluatorId", "startsAt");

-- CreateIndex
CREATE INDEX "Interview_applicationId_idx" ON "Interview"("applicationId");

-- CreateIndex
CREATE INDEX "Interview_roundId_idx" ON "Interview"("roundId");

-- CreateIndex
CREATE INDEX "Interview_startsAt_idx" ON "Interview"("startsAt");

-- CreateIndex
CREATE INDEX "InterviewAssignment_evaluatorId_idx" ON "InterviewAssignment"("evaluatorId");

-- CreateIndex
CREATE UNIQUE INDEX "InterviewAssignment_interviewId_evaluatorId_key" ON "InterviewAssignment"("interviewId", "evaluatorId");

-- CreateIndex
CREATE UNIQUE INDEX "Evaluation_assignmentId_key" ON "Evaluation"("assignmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Score_evaluationId_criterionId_key" ON "Score"("evaluationId", "criterionId");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "_CriterionToEvaluationRound_B_index" ON "_CriterionToEvaluationRound"("B");

-- CreateIndex
CREATE INDEX "_CriterionToInterviewAssignment_B_index" ON "_CriterionToInterviewAssignment"("B");

-- CreateIndex
CREATE INDEX "AuditLog_requestId_createdAt_idx" ON "AuditLog"("requestId", "createdAt");

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_hiredLocationId_fkey" FOREIGN KEY ("hiredLocationId") REFERENCES "RequestLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreselectionSuggestion" ADD CONSTRAINT "PreselectionSuggestion_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagerOpinion" ADD CONSTRAINT "ManagerOpinion_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationGrid" ADD CONSTRAINT "EvaluationGrid_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RecruitmentRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationGrid" ADD CONSTRAINT "EvaluationGrid_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "JobProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Criterion" ADD CONSTRAINT "Criterion_gridId_fkey" FOREIGN KEY ("gridId") REFERENCES "EvaluationGrid"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationRound" ADD CONSTRAINT "EvaluationRound_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RecruitmentRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoundCandidate" ADD CONSTRAINT "RoundCandidate_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "EvaluationRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoundCandidate" ADD CONSTRAINT "RoundCandidate_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalOpinion" ADD CONSTRAINT "FinalOpinion_roundCandidateId_fkey" FOREIGN KEY ("roundCandidateId") REFERENCES "RoundCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalOpinion" ADD CONSTRAINT "FinalOpinion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Availability" ADD CONSTRAINT "Availability_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Interview" ADD CONSTRAINT "Interview_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "EvaluationRound"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Interview" ADD CONSTRAINT "Interview_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewAssignment" ADD CONSTRAINT "InterviewAssignment_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "Interview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewAssignment" ADD CONSTRAINT "InterviewAssignment_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "InterviewAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Score" ADD CONSTRAINT "Score_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Score" ADD CONSTRAINT "Score_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "Criterion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CriterionToEvaluationRound" ADD CONSTRAINT "_CriterionToEvaluationRound_A_fkey" FOREIGN KEY ("A") REFERENCES "Criterion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CriterionToEvaluationRound" ADD CONSTRAINT "_CriterionToEvaluationRound_B_fkey" FOREIGN KEY ("B") REFERENCES "EvaluationRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CriterionToInterviewAssignment" ADD CONSTRAINT "_CriterionToInterviewAssignment_A_fkey" FOREIGN KEY ("A") REFERENCES "Criterion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CriterionToInterviewAssignment" ADD CONSTRAINT "_CriterionToInterviewAssignment_B_fkey" FOREIGN KEY ("B") REFERENCES "InterviewAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

