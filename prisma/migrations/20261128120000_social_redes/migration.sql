-- Módulo «Redes» (aditiva: solo crea tipos y tablas nuevos; no toca nada existente).
CREATE TYPE "SocialKind" AS ENUM ('REEL', 'POST', 'CAROUSEL', 'STORY');
CREATE TYPE "SocialStatus" AS ENUM ('BORRADOR', 'PENDIENTE', 'APROBADO', 'PROGRAMADO', 'PUBLICANDO', 'PUBLICADO', 'RECHAZADO', 'ERROR');
CREATE TYPE "SocialMediaKind" AS ENUM ('IMAGE', 'VIDEO');

CREATE TABLE "SocialPost" (
    "id" TEXT NOT NULL,
    "kind" "SocialKind" NOT NULL,
    "title" TEXT NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "status" "SocialStatus" NOT NULL DEFAULT 'PENDIENTE',
    "rejectReason" TEXT,
    "notes" TEXT,
    "externalId" TEXT,
    "permalink" TEXT,
    "publishedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "pieceId" TEXT NOT NULL,
    "weekLabel" TEXT,
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    "containerId" TEXT,
    "nextAttemptAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    CONSTRAINT "SocialPost_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialMedia" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "kind" "SocialMediaKind" NOT NULL,
    "objectKey" TEXT NOT NULL,
    "publicUrl" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "sha256" TEXT,
    "containerId" TEXT,
    "confirmedAt" TIMESTAMP(3),
    CONSTRAINT "SocialMedia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialEvent" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    CONSTRAINT "SocialEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    CONSTRAINT "SocialSetting_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "SocialPost_pieceId_key" ON "SocialPost"("pieceId");
CREATE INDEX "SocialPost_status_scheduledAt_idx" ON "SocialPost"("status", "scheduledAt");
CREATE INDEX "SocialPost_scheduledAt_idx" ON "SocialPost"("scheduledAt");
CREATE UNIQUE INDEX "SocialMedia_postId_order_key" ON "SocialMedia"("postId", "order");
CREATE INDEX "SocialEvent_postId_at_idx" ON "SocialEvent"("postId", "at");

ALTER TABLE "SocialMedia" ADD CONSTRAINT "SocialMedia_postId_fkey" FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialEvent" ADD CONSTRAINT "SocialEvent_postId_fkey" FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
