// apps/api/src/services/shifts.ts
import { PrismaClient, EmployeeType, Shift } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * createShiftIfInside
 * - Creates and returns a Shift only when the employee exists and has type === 'INSIDE'
 * - Returns the created Shift object, or `null` when the employee is FIELD/KITCHEN (no shift created)
 * - Throws when employee is not found or when Prisma raises an error
 *
 * Usage:
 *   await createShiftIfInside(employeeId, { openedAt: new Date(), waiterType: 'INSIDE', cashExpected: 0 });
 */
export async function createShiftIfInside(
  employeeId: number,
  data: Partial<Omit<Shift, "id" | "employeeId">> & { date?: string | Date } = {}
): Promise<Shift | null> {
  if (!Number.isFinite(employeeId) || employeeId <= 0) {
    throw new Error("invalid_employee_id");
  }

  const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!emp) {
    throw new Error(`employee_not_found:${employeeId}`);
  }

  // Only create shifts for INSIDE employees
  if (emp.type !== EmployeeType.INSIDE) {
    // intentional: do not create a shift for FIELD or KITCHEN employees
    // helpful info for logs / debugging
    console.info(`createShiftIfInside: skipping shift creation for non-INSIDE employee ${employeeId} (type=${emp.type})`);
    return null;
  }

  // Build payload: merge provided data but ensure employeeId is set
  const payload: any = {
    employeeId,
    date: data.date ? new Date(data.date) : new Date(),
    // allow callers to pass openedAt/closedAt/cashExpected/waiterType etc.
    ...data,
  };

  // Create shift in DB
  const shift = await prisma.shift.create({ data: payload });
  console.info(`createShiftIfInside: created shift ${shift.id} for employee ${employeeId}`);
  return shift;
}

/**
 * optionally export a helper that force-creates a shift (internal use only)
 * Use this carefully — it bypasses the INSIDE guard.
 */
export async function forceCreateShift(
  employeeId: number,
  data: Partial<Omit<Shift, "id" | "employeeId">> & { date?: string | Date } = {}
): Promise<Shift> {
  if (!Number.isFinite(employeeId) || employeeId <= 0) {
    throw new Error("invalid_employee_id");
  }
  const payload: any = {
    employeeId,
    date: data.date ? new Date(data.date) : new Date(),
    ...data,
  };
  const shift = await prisma.shift.create({ data: payload });
  console.info(`forceCreateShift: created shift ${shift.id} for employee ${employeeId}`);
  return shift;
}
