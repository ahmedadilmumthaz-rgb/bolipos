import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { ValidationPipe } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { join } from "path";
import helmet from "helmet";
import { PrismaExceptionFilter } from "./common/prisma-exception.filter";

/**
 * Fixed-window per-IP rate limiter (Express level, before all routes).
 * Generous enough for many POS terminals behind one office IP.
 */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 600;
const hits = new Map<string, { count: number; resetAt: number }>();

function windowLimiter(key: string, max: number) {
  const now = Date.now();
  let entry = hits.get(key);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    hits.set(key, entry);
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (now > v.resetAt) hits.delete(k);
    }
  }
  entry.count++;
  return entry.count > max;
}

function rateLimiter(req: any, res: any, next: () => void) {
  const key = req.ip || "unknown";
  if (windowLimiter(key + ":global", MAX_PER_WINDOW)) {
    res.status(429).json({ statusCode: 429, message: "Too many requests, slow down." });
    return;
  }
  next();
}

/**
 * Strict limiter for credential endpoints (brute-force protection).
 * Behind Cloudflare the real client IP arrives via CF-Connecting-IP —
 * nginx is configured with the Cloudflare real-IP module (see DEPLOYMENT.md).
 */
const AUTH_LIMIT_PER_MIN = 10;

function authRateLimiter(req: any, res: any, next: () => void) {
  const path = req.originalUrl?.split("?")[0] || "";
  const isAuth =
    (req.method === "POST" && (path === "/auth/login" || path === "/auth/register" || path.startsWith("/portal/auth/login"))) ||
    (req.method === "POST" && path.startsWith("/auth/resend-verification"));
  if (!isAuth) { next(); return; }
  const key = (req.ip || "unknown") + ":auth";
  if (windowLimiter(key, AUTH_LIMIT_PER_MIN)) {
    res.status(429).json({ statusCode: 429, message: "Too many attempts. Try again in a minute." });
    return;
  }
  next();
}

async function bootstrap() {
  // Fail fast in production if critical configuration is missing.
  if (process.env.NODE_ENV === "production") {
    for (const key of ["JWT_SECRET", "DATABASE_URL"]) {
      if (!process.env[key]) {
        console.error(`FATAL: ${key} must be set in production.`);
        process.exit(1);
      }
    }
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useStaticAssets(join(__dirname, "..", "public"));

  // Behind a reverse proxy chain (Cloudflare → nginx → API), trust N hops so
  // req.ip — used by the rate limiters — is the real client address.
  // DEPLOYMENT.md sets TRUST_PROXY=2 (Cloudflare + nginx).
  const trustProxy = process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : false;
  if (trustProxy) app.set("trust proxy", trustProxy);

  app.use(rateLimiter);
  app.use(authRateLimiter);

  app.use(
    helmet({
      // Uploaded images are served from the API origin and consumed by the
      // web app — allow cross-origin resource reads.
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    })
  );

  // In production only the configured frontend origin is allowed; the
  // localhost dev origins are deliberately excluded.
  const corsOrigins = [
    process.env.FRONTEND_URL || "http://localhost:3000",
    ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:3000", "http://localhost:4177"]),
  ].filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  );
  app.useGlobalFilters(new PrismaExceptionFilter());

  const port = process.env.PORT || 4000;
  await app.listen(port);
  // Drain open connections (DB, sockets) on systemd stop/restart.
  app.enableShutdownHooks();
  console.log(`API running on http://localhost:${port}`);
}

bootstrap();

