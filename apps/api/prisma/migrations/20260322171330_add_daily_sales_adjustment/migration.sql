-- CreateTable
CREATE TABLE "DailySalesAdjustment" (
    "id" SERIAL NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "employeeType" "EmployeeType" NOT NULL,
    "originalSales" DECIMAL(12,2) NOT NULL,
    "adjustedSales" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" INTEGER,

    CONSTRAINT "DailySalesAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DailySalesAdjustment_employeeId_date_idx" ON "DailySalesAdjustment"("employeeId", "date");

-- CreateIndex (named to match Prisma schema)
CREATE UNIQUE INDEX "unique_daily_adjustment" ON "DailySalesAdjustment"("employeeId", "date", "employeeType");
