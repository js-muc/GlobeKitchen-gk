// apps/api/src/lib/commission.ts
// Shared commission calculation utilities

import { prisma } from "./prisma.js";

// Type for commission brackets from database
export type Bracket = { min: number; max: number; fixed: number };

/** Parse brackets JSON from commission plan */
export function parseBracketsJson(raw: any): Bracket[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((b) => ({
        min: Number((b as any)?.min ?? NaN),
        max: Number((b as any)?.max ?? NaN),
        fixed: Number((b as any)?.fixed ?? NaN),
      }))
      .filter((b) => Number.isFinite(b.min) && Number.isFinite(b.max) && Number.isFinite(b.fixed))
      .sort((a, b) => a.min - b.min);
  }
  try {
    return parseBracketsJson(JSON.parse(String(raw)));
  } catch {
    return [];
  }
}

/** Match amount against brackets and return fixed commission if found */
export function matchBracket(brackets: Bracket[], value: number): Bracket | null {
  for (const b of brackets) {
    if (value >= b.min && value <= b.max) return b;
  }
  return null;
}

/** Get default commission plan for a given role */
export async function getDefaultPlan(role: string) {
  return prisma.commissionPlan.findFirst({ where: { role: role as any, isDefault: true } });
}
