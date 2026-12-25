// Pure, testable mail-provider resolution. Platform delivery resolves only
// from environment config; tenant delivery resolves only from that tenant's
// saved settings. No implicit fallback across ownership boundaries.

export class MailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailConfigError";
  }
}

export interface TenantMailSettings {
  mailProvider: string | null;
  mailgunDomain: string | null;
  mailgunApiKey: string | null; // decrypted
  mailgunFrom: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  smtpPass: string | null; // decrypted
  smtpFrom: string | null;
}

export type TenantMailConfig =
  | { kind: "mailgun"; apiKey: string; domain: string; from: string }
  | { kind: "smtp"; host: string; port: number; secure: boolean; user: string; pass: string; from: string }
  | { kind: "none" }
  | { kind: "incomplete"; provider: "mailgun" | "smtp"; missing: string[] };

export type PlatformMailConfig =
  | { kind: "mailgun"; apiKey: string; domain: string; baseUrl: string; from: string }
  | { kind: "smtp"; host: string; port: number; secure: boolean; user: string; pass: string; from: string }
  | null;

export type ResolvedTenantMailConfig = Extract<TenantMailConfig, { kind: "mailgun" | "smtp" }>;
export type ResolvedPlatformMailConfig = Exclude<PlatformMailConfig, null>;

export function resolvePlatformConfig(env: NodeJS.ProcessEnv): PlatformMailConfig {
  if (env.MAILGUN_API_KEY && env.MAILGUN_DOMAIN) {
    const domain = env.MAILGUN_DOMAIN;
    return {
      kind: "mailgun",
      apiKey: env.MAILGUN_API_KEY,
      domain,
      baseUrl: env.MAILGUN_BASE_URL || env.MAILGUN_URL || "https://api.mailgun.net",
      from: env.MAILGUN_FROM || env.MAIL_FROM || `noreply@${domain}`,
    };
  }
  if (env.SMTP_HOST) {
    const port = parseInt(env.SMTP_PORT || "587", 10);
    return {
      kind: "smtp",
      host: env.SMTP_HOST,
      port,
      secure: env.SMTP_PORT === "465",
      user: env.SMTP_USER || "",
      pass: env.SMTP_PASS || "",
      from: env.MAIL_FROM || "noreply@boliflow.com",
    };
  }
  return null;
}

export function resolveTenantConfig(s: TenantMailSettings): TenantMailConfig {
  const hasMailgun = !!(s.mailgunDomain && s.mailgunApiKey);
  const hasSmtp = !!s.smtpHost;

  let provider: "mailgun" | "smtp" | null = null;
  if (s.mailProvider === "mailgun") provider = "mailgun";
  else if (s.mailProvider === "smtp") provider = "smtp";
  else if (hasMailgun) provider = "mailgun";
  else if (hasSmtp) provider = "smtp";

  if (!provider) return { kind: "none" };

  if (provider === "mailgun") {
    const missing: string[] = [];
    if (!s.mailgunDomain) missing.push("mailgunDomain");
    if (!s.mailgunApiKey) missing.push("mailgunApiKey");
    if (missing.length) return { kind: "incomplete", provider, missing };
    return {
      kind: "mailgun",
      apiKey: s.mailgunApiKey!,
      domain: s.mailgunDomain!,
      from: s.mailgunFrom || `noreply@${s.mailgunDomain}`,
    };
  }

  const missing: string[] = [];
  if (!s.smtpHost) missing.push("smtpHost");
  if (!s.smtpFrom) missing.push("smtpFrom");
  if (missing.length) return { kind: "incomplete", provider, missing };
  return {
    kind: "smtp",
    host: s.smtpHost!,
    port: s.smtpPort || 587,
    secure: s.smtpPort === 465,
    user: s.smtpUser || "",
    pass: s.smtpPass || "",
    from: s.smtpFrom!,
  };
}
