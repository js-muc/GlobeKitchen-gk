-- CreateEnum
CREATE TYPE "CommissionRole" AS ENUM ('INSIDE', 'FIELD');

-- CreateEnum
CREATE TYPE "EmployeeRole" AS ENUM ('KITCHEN', 'WAITER', 'CHEF', 'CASHIER', 'MANAGER');

-- CreateEnum
CREATE TYPE "EmployeeType" AS ENUM ('INSIDE', 'FIELD', 'KITCHEN');

-- CreateEnum
CREATE TYPE "TableCode" AS ENUM ('A6', 'A7', 'A8', 'A9');

-- CreateEnum
CREATE TYPE "MovementDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "StockMoveKind" AS ENUM ('PURCHASE', 'USAGE', 'ADJUSTMENT', 'CONVERSION');

-- CreateEnum
CREATE TYPE "DeductionReason" AS ENUM ('ADVANCE', 'BREAKAGE', 'LOSS', 'OTHER');

-- CreateEnum
CREATE TYPE "WaiterType" AS ENUM ('INSIDE', 'FIELD');

-- CreateEnum
CREATE TYPE "SaleLineStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StockAdjKind" AS ENUM ('TAKE', 'ADD', 'RETURN');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'STAFF');

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "role" "UserRole" DEFAULT 'STAFF',

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "role" "EmployeeRole" NOT NULL DEFAULT 'WAITER',
    "type" "EmployeeType" NOT NULL DEFAULT 'INSIDE',
    "tableCode" "TableCode",
    "phone" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "salaryMonthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "commissionPlanId" INTEGER,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MenuItem" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'unit',
    "priceSell" DECIMAL(10,2) NOT NULL,
    "costUnit" DECIMAL(10,2),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lowStockThreshold" DECIMAL(16,3),

    CONSTRAINT "MenuItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversion" (
    "id" SERIAL NOT NULL,
    "fromItemId" INTEGER NOT NULL,
    "toItemId" INTEGER NOT NULL,
    "factor" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "Conversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" SERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "direction" "MovementDirection" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost" DECIMAL(10,2),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" "StockMoveKind" NOT NULL DEFAULT 'PURCHASE',
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "qty" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "created_by_user_id" INTEGER,
    "meta" JSONB,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TableSale" (
    "id" SERIAL NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "waiterId" INTEGER NOT NULL,
    "tableCode" "TableCode" NOT NULL,
    "itemId" INTEGER NOT NULL,
    "qty" DECIMAL(10,2) NOT NULL,
    "priceEach" DECIMAL(10,2) NOT NULL,
    "discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "lossQty" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TableSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldDispatch" (
    "id" SERIAL NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "waiterId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "qtyDispatched" DECIMAL(10,2) NOT NULL,
    "priceEach" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FieldDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldReturn" (
    "id" SERIAL NOT NULL,
    "dispatchId" INTEGER NOT NULL,
    "qtyReturned" DECIMAL(10,2) NOT NULL,
    "lossQty" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cashCollected" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FieldReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryDeduction" (
    "id" SERIAL NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "amount" DECIMAL(10,2) NOT NULL,
    "reason" "DeductionReason" NOT NULL,
    "note" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" INTEGER,

    CONSTRAINT "SalaryDeduction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollRun" (
    "id" SERIAL NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" INTEGER,

    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollLine" (
    "id" SERIAL NOT NULL,
    "payrollRunId" INTEGER NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "gross" DECIMAL(10,2) NOT NULL,
    "deductionsApplied" DECIMAL(10,2) NOT NULL,
    "carryForward" DECIMAL(10,2) NOT NULL,
    "netPay" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shift" (
    "id" SERIAL NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "waiterType" "WaiterType" NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "openingFloat" DECIMAL(12,2),
    "notes" TEXT,
    "tableCode" TEXT,
    "route" TEXT,
    "grossSales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "discounts" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "returnsValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "netSales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cashRemit" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleLine" (
    "id" SERIAL NOT NULL,
    "shiftId" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "itemId" INTEGER NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "tableCode" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "SaleLineStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "cancelledByUserId" INTEGER,
    "commissionEarned" DECIMAL(10,2),
    "commissionRate" DECIMAL(5,2),

    CONSTRAINT "SaleLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" SERIAL NOT NULL,
    "shiftId" INTEGER NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "tableCode" TEXT,
    "waiterType" "WaiterType" NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "taxTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "discountTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockAdj" (
    "id" SERIAL NOT NULL,
    "shiftId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "itemId" INTEGER NOT NULL,
    "kind" "StockAdjKind" NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "unitCost" DECIMAL(12,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockAdj_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftCashup" (
    "id" SERIAL NOT NULL,
    "shiftId" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "note" TEXT,
    "submittedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftCashup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionPlan" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "role" "CommissionRole" NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "bracketsJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommissionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement_backup" (
    "id" INTEGER,
    "itemId" INTEGER,
    "direction" "MovementDirection",
    "quantity" INTEGER,
    "unitCost" DECIMAL(10,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3),
    "kind" "StockMoveKind",
    "date" TIMESTAMP(3),
    "qty" DECIMAL(12,2),
    "totalCost" DECIMAL(12,2),
    "createdByUserId" INTEGER,
    "meta" JSONB
);

-- CreateTable
CREATE TABLE "StockMovement_backup_before_rename" (
    "id" INTEGER,
    "itemId" INTEGER,
    "direction" "MovementDirection",
    "quantity" INTEGER,
    "unitCost" DECIMAL(10,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3),
    "kind" "StockMoveKind",
    "date" TIMESTAMP(3),
    "qty" DECIMAL(12,2),
    "totalCost" DECIMAL(12,2),
    "createdByUserId" INTEGER,
    "meta" JSONB
);

-- CreateTable
CREATE TABLE "StockMovement_problem_rows" (
    "id" INTEGER,
    "itemId" INTEGER,
    "direction" "MovementDirection",
    "quantity" INTEGER,
    "unitCost" DECIMAL(10,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3),
    "kind" "StockMoveKind",
    "date" TIMESTAMP(3),
    "qty" DECIMAL(12,2),
    "totalCost" DECIMAL(12,2),
    "createdByUserId" INTEGER,
    "meta" JSONB
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "MenuItem_name_key" ON "MenuItem"("name");

-- CreateIndex
CREATE INDEX "StockMovement_direction_idx" ON "StockMovement"("direction");

-- CreateIndex
CREATE INDEX "StockMovement_createdAt_idx" ON "StockMovement"("created_at");

-- CreateIndex
CREATE INDEX "StockMovement_itemId_createdAt_idx" ON "StockMovement"("item_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "FieldReturn_dispatchId_key" ON "FieldReturn"("dispatchId");

-- CreateIndex
CREATE INDEX "SalaryDeduction_employeeId_date_idx" ON "SalaryDeduction"("employeeId", "date");

-- CreateIndex
CREATE INDEX "SalaryDeduction_reason_date_idx" ON "SalaryDeduction"("reason", "date");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRun_periodYear_periodMonth_key" ON "PayrollRun"("periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "PayrollLine_payrollRunId_idx" ON "PayrollLine"("payrollRunId");

-- CreateIndex
CREATE INDEX "PayrollLine_employeeId_idx" ON "PayrollLine"("employeeId");

-- CreateIndex
CREATE INDEX "Shift_date_employeeId_idx" ON "Shift"("date", "employeeId");

-- CreateIndex
CREATE INDEX "SaleLine_shiftId_date_idx" ON "SaleLine"("shiftId", "date");

-- CreateIndex
CREATE INDEX "Order_shiftId_idx" ON "Order"("shiftId");

-- CreateIndex
CREATE INDEX "Order_employeeId_createdAt_idx" ON "Order"("employeeId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "StockAdj_shiftId_date_idx" ON "StockAdj"("shiftId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftCashup_shiftId_key" ON "ShiftCashup"("shiftId");

-- CreateIndex
CREATE INDEX "ShiftCashup_createdAt_idx" ON "ShiftCashup"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionPlan_name_key" ON "CommissionPlan"("name");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_commissionPlanId_fkey" FOREIGN KEY ("commissionPlanId") REFERENCES "CommissionPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversion" ADD CONSTRAINT "Conversion_fromItemId_fkey" FOREIGN KEY ("fromItemId") REFERENCES "MenuItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversion" ADD CONSTRAINT "Conversion_toItemId_fkey" FOREIGN KEY ("toItemId") REFERENCES "MenuItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("item_id") REFERENCES "MenuItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableSale" ADD CONSTRAINT "TableSale_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MenuItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableSale" ADD CONSTRAINT "TableSale_waiterId_fkey" FOREIGN KEY ("waiterId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldDispatch" ADD CONSTRAINT "FieldDispatch_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MenuItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldDispatch" ADD CONSTRAINT "FieldDispatch_waiterId_fkey" FOREIGN KEY ("waiterId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldReturn" ADD CONSTRAINT "FieldReturn_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "FieldDispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryDeduction" ADD CONSTRAINT "SalaryDeduction_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MenuItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MenuItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockAdj" ADD CONSTRAINT "StockAdj_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftCashup" ADD CONSTRAINT "ShiftCashup_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
