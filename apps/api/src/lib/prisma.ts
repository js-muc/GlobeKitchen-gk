// apps/api/src/lib/prisma.ts
import { PrismaClient } from "@prisma/client";

/**
 * Keep a single PrismaClient instance in dev to avoid connection storms
 * during HMR / server restarts. Use `globalThis` for ESM + Node compat.
 */

declare global {
  // eslint-disable-next-line no-var
  // attach to globalThis for type-checking; optional because it may not exist
  // during first evaluation.
  // Use PrismaClient | undefined so TS allows undefined check later.
  var __globeKitchenPrisma: PrismaClient | undefined;
}

const createClient = () =>
  new PrismaClient({
    log: process.env.NODE_ENV === "production" ? [] : ["query", "info", "warn", "error"],
  });

// Use globalThis for cross-platform global access (works in ESM + CJS + browser)
const g = globalThis as unknown as { __globeKitchenPrisma?: PrismaClient };

export const prisma: PrismaClient = g.__globeKitchenPrisma ?? createClient();

// Cache on globalThis in development to avoid multiple clients on HMR
if (!g.__globeKitchenPrisma) {
  g.__globeKitchenPrisma = prisma;
}

// optional: default export if you prefer
export default prisma;
