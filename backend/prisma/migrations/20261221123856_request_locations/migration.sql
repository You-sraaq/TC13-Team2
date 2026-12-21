-- AlterTable
ALTER TABLE "RecruitmentRequest" DROP COLUMN "positions";

-- CreateTable
CREATE TABLE "RequestLocation" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "city" TEXT NOT NULL,
    "positions" INTEGER NOT NULL,

    CONSTRAINT "RequestLocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RequestLocation_requestId_city_key" ON "RequestLocation"("requestId", "city");

-- AddForeignKey
ALTER TABLE "RequestLocation" ADD CONSTRAINT "RequestLocation_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RecruitmentRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

