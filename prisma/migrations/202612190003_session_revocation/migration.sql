-- Add session revocation state. Existing rows remain active (revokedAt = NULL).
ALTER TABLE "sessions" ADD COLUMN "revokedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "sessions_userId_revokedAt_idx" ON "sessions"("userId", "revokedAt");
