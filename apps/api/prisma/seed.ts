// apps/api/prisma/seed.ts
import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { seedCommissionPlans } from "../src/seeds/commissionPlans.js";


const prisma = new PrismaClient();

async function main() {
  // ✅ FIRST: seed commission plans (always safe, uses upsert)
  await seedCommissionPlans();

  // ✅ THEN: seed admin user
  const adminEmail = "adminalice@gmail.com";
  const adminPassword = "Admin123";

  const existing = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (existing) {
    console.log("✅ Admin user already exists");
    return;
  }

  const hashed = await bcrypt.hash(adminPassword, 10);

  await prisma.user.create({
    data: {
      email: adminEmail,
      password: hashed,
      role: UserRole.ADMIN,
    },
  });

  console.log("✅ Admin user created");
  console.log("   Email:", adminEmail);
  console.log("   Password:", adminPassword);
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
