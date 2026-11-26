-- AlterTable
ALTER TABLE "Certificate" ADD COLUMN     "revokeNote" TEXT,
ADD COLUMN     "revokedAt" TIMESTAMP(3);
