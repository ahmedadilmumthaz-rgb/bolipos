import { PrismaClient } from "@prisma/client";
import { generateUniqueOutletCode, seedOutletSettings } from "../src/common/outlet.util";

const prisma = new PrismaClient();

async function main() {
  // 1. Ensure Trial plan exists
  const trialPlan = await prisma.plan.upsert({
    where: { name: "Trial" },
    update: {},
    create: {
      name: "Trial",
      maxUsers: 2,
      maxOutlets: 1,
      modules: ["pos", "inventory", "customers", "payments", "reporting"],
      monthlyPrice: 0,
    },
  });
  console.log(`Trial plan ready (${trialPlan.id})`);

  // 2. Assign Trial plan to tenants without one
  const noPlanTenants = await prisma.tenant.findMany({
    where: { planId: null },
    select: { id: true, name: true },
  });
  for (const t of noPlanTenants) {
    await prisma.tenant.update({ where: { id: t.id }, data: { planId: trialPlan.id } });
    console.log(`Assigned Trial plan to tenant: ${t.name}`);
  }

  // 3. Backfill outlet codes
  const outlets = await prisma.outlet.findMany({
    where: { code: null },
    select: { id: true, name: true },
  });
  for (const o of outlets) {
    const code = await generateUniqueOutletCode(prisma as any);
    await prisma.outlet.update({ where: { id: o.id }, data: { code } });
    console.log(`Assigned code ${code} to outlet: ${o.name}`);
  }

  // 4. Create OutletSettings for outlets missing them
  const allOutlets = await prisma.outlet.findMany({ select: { id: true, tenantId: true, name: true } });
  for (const o of allOutlets) {
    const existing = await prisma.outletSettings.findUnique({ where: { outletId: o.id } });
    if (!existing) {
      await seedOutletSettings(prisma as any, o.id, o.tenantId);
      console.log(`Seeded outlet settings for: ${o.name}`);
    }
  }

  console.log("Backfill completed successfully");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
