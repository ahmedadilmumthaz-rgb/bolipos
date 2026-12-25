import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

const TABLES: { key: string; table: string; accessor: string }[] = [
  { key: "users", table: "User", accessor: "user" },
  { key: "products", table: "Product", accessor: "product" },
  { key: "categories", table: "Category", accessor: "category" },
  { key: "customers", table: "Customer", accessor: "customer" },
  { key: "sales", table: "Sale", accessor: "sale" },
  { key: "saleItems", table: "SaleItem", accessor: "saleItem" },
  { key: "payments", table: "CustomerPayment", accessor: "customerPayment" },
  { key: "purchaseOrders", table: "PurchaseOrder", accessor: "purchaseOrder" },
  { key: "goodsReceipts", table: "GoodsReceipt", accessor: "goodsReceipt" },
  { key: "stockMovements", table: "StockMovement", accessor: "stockMovement" },
  { key: "stockTransfers", table: "StockTransfer", accessor: "stockTransfer" },
  { key: "assets", table: "FixedAsset", accessor: "fixedAsset" },
  { key: "reservations", table: "Reservation", accessor: "reservation" },
  { key: "loyalty", table: "LoyaltyTransaction", accessor: "loyaltyTransaction" },
  { key: "tables", table: "RestaurantTable", accessor: "restaurantTable" },
];

const TEMP_DB = "pos_db_backup_test";

function findPgTool(tool: string): string {
  const roots = ["C:\\Program Files\\PostgreSQL", "C:\\Program Files (x86)\\PostgreSQL"];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const ver of fs.readdirSync(root)) {
      const exe = path.join(root, ver, "bin", `${tool}.exe`);
      if (fs.existsSync(exe)) return exe;
    }
  }
  return tool;
}

function readDatabaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(process.cwd(), ".env");
  try {
    const content = fs.readFileSync(envPath, "utf8");
    const m = content.match(/DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/);
    if (m) return m[1];
  } catch {}
  throw new BadRequestException("DATABASE_URL not found");
}

function withDb(url: string, db: string): string {
  return url.replace(/\/[^/]*$/, `/${db}`);
}

@Injectable()
export class SystemBackupService {
  constructor(private prisma: PrismaService) {}

  async create(tenantId: string) {
    const url = readDatabaseUrl();
    const pgDump = findPgTool("pg_dump");
    const backupDir = path.join(process.cwd(), "backups");
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    const filename = `backup-${new Date().toISOString().replace(/[:.]/g, "-")}.sql`;
    const filePath = path.join(backupDir, filename);

    try {
      execSync(`"${pgDump}" --dbname="${url}" --file="${filePath}" --format=plain --no-owner --no-privileges`, { stdio: "pipe" });
      const sizeBytes = fs.statSync(filePath).size;

      const snapshot: Record<string, number> = {};
      for (const t of TABLES) {
        snapshot[t.key] = await (this.prisma as any)[t.accessor].count();
      }

      const job = await this.prisma.backupJob.create({
        data: { tenantId, filename, sizeBytes, status: "completed", snapshot, notes: `Full database dump (${TABLES.length} tables snapshot)` },
      });

      return { ...job, checks: Object.keys(snapshot).length };
    } catch (err: any) {
      const job = await this.prisma.backupJob.create({
        data: { tenantId, filename, sizeBytes: 0, status: "failed", notes: `Backup failed: ${err.message?.slice(0, 300)}` },
      });
      throw new BadRequestException(`Backup failed: ${err.message}`);
    }
  }

  async list(tenantId: string) {
    return this.prisma.backupJob.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
  }

  async validate(tenantId: string, id: string) {
    const job = await this.prisma.backupJob.findFirst({ where: { id, tenantId } });
    if (!job) throw new NotFoundException("Backup job not found");
    if (!job.snapshot) throw new BadRequestException("Backup has no snapshot to validate");

    const url = readDatabaseUrl();
    const psql = findPgTool("psql");
    const backupDir = path.join(process.cwd(), "backups");
    const filePath = path.join(backupDir, job.filename);
    if (!fs.existsSync(filePath)) throw new BadRequestException("Backup file is missing on disk");

    const postgresUrl = withDb(url, "postgres");
    const tempUrl = withDb(url, TEMP_DB);
    const started = Date.now();

    try {
      // Recreate a clean temp database
      execSync(`"${psql}" --dbname="${postgresUrl}" -c "DROP DATABASE IF EXISTS ${TEMP_DB}"`, { stdio: "pipe" });
      execSync(`"${psql}" --dbname="${postgresUrl}" -c "CREATE DATABASE ${TEMP_DB}"`, { stdio: "pipe" });

      // Restore the dump
      execSync(`"${psql}" --dbname="${tempUrl}" --file="${filePath}" -v ON_ERROR_STOP=1`, { stdio: "pipe" });

      // Count rows in the restored temp DB (via a temp SQL file to avoid shell quoting issues)
      const selectSql = TABLES.map((t) => `SELECT '${t.table}' AS t, count(*) AS c FROM "${t.table}"`).join(" UNION ALL ") + ";";
      const countFile = path.join(backupDir, "count-tmp.sql");
      fs.writeFileSync(countFile, selectSql);
      let raw = "";
      try {
        raw = execSync(`"${psql}" --dbname="${tempUrl}" -tA -f "${countFile}"`, { stdio: "pipe" }).toString();
      } finally {
        try { fs.unlinkSync(countFile); } catch {}
      }

      const restored: Record<string, number> = {};
      for (const line of raw.split("\n")) {
        const [table, count] = line.split("|");
        if (table && count != null) restored[table.trim()] = parseInt(count, 10);
      }

      // Compare against snapshot
      const checks: Record<string, boolean> = {};
      let allPassed = true;
      for (const t of TABLES) {
        const snap = (job.snapshot as Record<string, number>)[t.key] ?? 0;
        const got = restored[t.table] ?? -1;
        const ok = snap === got;
        checks[t.key] = ok;
        if (!ok) allPassed = false;
      }

      const durationSeconds = Math.round((Date.now() - started) / 1000);
      const validationStatus = allPassed ? "passed" : "failed";

      await this.prisma.backupJob.update({
        where: { id },
        data: {
          validationStatus,
          validationAt: new Date(),
          notes: `${validationStatus.toUpperCase()} — ${TABLES.length} tables compared in ${durationSeconds}s`,
        },
      });

      // Clean up the temp DB
      execSync(`"${psql}" --dbname="${postgresUrl}" -c "DROP DATABASE IF EXISTS ${TEMP_DB}"`, { stdio: "pipe" }).toString();

      return {
        status: validationStatus,
        backupDate: job.createdAt.toISOString().slice(0, 10),
        durationSeconds,
        checks,
      };
    } catch (err: any) {
      await this.prisma.backupJob.update({
        where: { id },
        data: { validationStatus: "failed", validationAt: new Date(), notes: `Validation failed: ${err.message?.slice(0, 300)}` },
      });
      try { execSync(`"${psql}" --dbname="${postgresUrl}" -c "DROP DATABASE IF EXISTS ${TEMP_DB}"`, { stdio: "pipe" }); } catch {}
      throw new BadRequestException(`Restore validation failed: ${err.message}`);
    }
  }

  async status(tenantId: string) {
    const [lastBackup, lastValidation] = await Promise.all([
      this.prisma.backupJob.findFirst({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
      this.prisma.backupJob.findFirst({ where: { tenantId, validationAt: { not: null } }, orderBy: { validationAt: "desc" } }),
    ]);
    const total = await this.prisma.backupJob.count({ where: { tenantId } });
    return {
      lastBackup,
      lastValidation,
      totalBackups: total,
      passedValidations: await this.prisma.backupJob.count({ where: { tenantId, validationStatus: "passed" } }),
      failedValidations: await this.prisma.backupJob.count({ where: { tenantId, validationStatus: "failed" } }),
    };
  }
}
