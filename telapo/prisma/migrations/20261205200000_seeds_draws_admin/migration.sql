-- AlterTable
ALTER TABLE "User" ADD COLUMN     "dataConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "isAdmin" BOOLEAN NOT NULL DEFAULT false;

-- DropTable
DROP TABLE "DrawSeed";

-- CreateTable
CREATE TABLE "Seed" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "groups" JSONB NOT NULL,
    "edges" JSONB NOT NULL,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Seed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Draw" (
    "id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "seedId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "Draw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrawPair" (
    "id" UUID NOT NULL,
    "drawId" UUID NOT NULL,
    "slot" TEXT NOT NULL,
    "giverId" UUID NOT NULL,
    "receiverId" UUID NOT NULL,

    CONSTRAINT "DrawPair_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DrawPair_drawId_giverId_key" ON "DrawPair"("drawId", "giverId");

-- CreateIndex
CREATE UNIQUE INDEX "DrawPair_drawId_receiverId_key" ON "DrawPair"("drawId", "receiverId");

-- AddForeignKey
ALTER TABLE "Draw" ADD CONSTRAINT "Draw_seedId_fkey" FOREIGN KEY ("seedId") REFERENCES "Seed"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawPair" ADD CONSTRAINT "DrawPair_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "Draw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawPair" ADD CONSTRAINT "DrawPair_giverId_fkey" FOREIGN KEY ("giverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawPair" ADD CONSTRAINT "DrawPair_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

