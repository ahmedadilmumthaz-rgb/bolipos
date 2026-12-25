// Idempotent credential migration: encrypts existing plaintext tenant
// SMTP passwords and Mailgun API keys. Fail-safe: aborts without modifying
// anything if ENCRYPTION_KEY is missing or invalid.
//
// Run with:  npx ts-node prisma/encrypt-credentials.ts
// (requires ENCRYPTION_KEY in .env — 64 hex chars / 32 bytes)
import { PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";
import { encryptSecret, isEncrypted } from "../src/common/crypto.util";

function loadEnv() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"?([^"\r\n]*)"?\s*$/);
    if (m) process.env[m[1]] = m[2];
  }
}

async function main() {
  loadEnv();
  const key = process.env.ENCRYPTION_KEY;
  if (!key || !/^[0-9a-fA-F]{64}$/.test(key)) {
    console.error("ENCRYPTION_KEY is missing or invalid (must be 64 hex chars). Aborting — no credentials were modified.");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const settings = await prisma.tenantSettings.findMany({
    select: { tenantId: true, smtpPass: true, mailgunApiKey: true },
  });

  let encrypted = 0;
  let skipped = 0;
  for (const s of settings) {
    const data: Record<string, string> = {};
    if (s.smtpPass && !isEncrypted(s.smtpPass)) data.smtpPass = encryptSecret(s.smtpPass);
    if (s.mailgunApiKey && !isEncrypted(s.mailgunApiKey)) data.mailgunApiKey = encryptSecret(s.mailgunApiKey);
    if (Object.keys(data).length > 0) {
      await prisma.tenantSettings.update({ where: { tenantId: s.tenantId }, data });
      encrypted++;
    } else {
      skipped++;
    }
  }

  console.log(`Encrypted credentials for ${encrypted} tenant(s); skipped ${skipped} (already encrypted or empty).`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error("Migration failed — no data was destroyed:", e?.message || e);
  process.exit(1);
});
