ALTER TYPE "Role" ADD VALUE 'PRODUCT_MANAGER';
CREATE TABLE "ProductManagerNote" ("id" TEXT NOT NULL, "companyId" TEXT NOT NULL, "authorId" TEXT NOT NULL, "targetType" TEXT NOT NULL, "targetId" TEXT, "body" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "ProductManagerNote_pkey" PRIMARY KEY ("id"));
CREATE INDEX "ProductManagerNote_companyId_targetType_targetId_idx" ON "ProductManagerNote"("companyId","targetType","targetId");
CREATE INDEX "ProductManagerNote_companyId_authorId_idx" ON "ProductManagerNote"("companyId","authorId");
