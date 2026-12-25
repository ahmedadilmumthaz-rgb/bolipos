import { Injectable } from "@nestjs/common";
import * as nodemailer from "nodemailer";
import { PrismaService } from "./prisma.service";
import { DEFAULT_TEMPLATES, getDefaultTemplate, interpolate } from "./email-templates";
import { SmtpMailProvider, MailgunMailProvider, MailProvider, MailMessage } from "./mail.providers";
import { resolvePlatformConfig, resolveTenantConfig, TenantMailSettings, ResolvedTenantMailConfig, ResolvedPlatformMailConfig, MailConfigError } from "./mail.resolution";
import { encryptSecret, decryptSecret } from "./crypto.util";

export { MailConfigError };

@Injectable()
export class MailService {
  private systemSmtp: nodemailer.Transporter | null = null;
  private tenantSmtp = new Map<string, nodemailer.Transporter>();
  private platformMailgun: MailgunMailProvider | null = null;
  private tenantMailgun = new Map<string, MailgunMailProvider>();

  constructor(private prisma: PrismaService) {}

  // ── Platform delivery (platform-owned emails only) ───────

  async sendPlatformMail(to: string, subject: string, html: string) {
    if (!to) return;
    const cfg = resolvePlatformConfig(process.env);
    if (!cfg) {
      console.warn("Platform mail not configured — skipping email to", to);
      return;
    }
    const provider = this.platformProvider(cfg);
    await provider.send({ from: cfg.from, to, subject, html });
  }

  async sendPlatformTemplate(key: string, to: string, vars: Record<string, any>) {
    const rendered = await this.renderTemplate(key, undefined, vars);
    if (!rendered) {
      console.warn(`No template found for "${key}"`);
      return;
    }
    await this.sendPlatformMail(to, rendered.subject, rendered.html);
  }

  // ── Tenant delivery (tenant business emails only) ────────

  async sendTenantMail(tenantId: string, to: string, subject: string, html: string) {
    if (!to) return;
    const settings = await this.readTenantMailSettings(tenantId);
    const cfg = resolveTenantConfig(settings);
    if (cfg.kind === "none") {
      throw new MailConfigError(`Tenant ${tenantId} has no email provider configured`);
    }
    if (cfg.kind === "incomplete") {
      throw new MailConfigError(`Tenant ${tenantId} ${cfg.provider} provider is incomplete: missing ${cfg.missing.join(", ")}`);
    }
    const provider = this.tenantProvider(tenantId, cfg);
    await provider.send({ from: cfg.from, to, subject, html });
  }

  async sendTenantTemplate(tenantId: string, key: string, to: string, vars: Record<string, any>) {
    const rendered = await this.renderTemplate(key, tenantId, vars);
    if (!rendered) {
      console.warn(`No template found for "${key}"`);
      return;
    }
    await this.sendTenantMail(tenantId, to, rendered.subject, rendered.html);
  }

  // ── Test sends ───────────────────────────────────────────

  async sendTestEmail(to: string, config: { host: string; port: number; user: string; pass: string; from: string }) {
    const transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    });
    await transport.sendMail({
      from: config.from,
      to,
      subject: "BoliPOS — Test Email",
      html: "<p>This is a test email from BoliPOS. Your SMTP settings are working correctly.</p>",
    });
  }

  async sendTestMailgun(to: string, config: { domain: string; apiKey: string; baseUrl: string; from: string }) {
    const provider = new MailgunMailProvider(config.apiKey, config.domain, config.baseUrl);
    await provider.send({
      from: config.from,
      to,
      subject: "BoliPOS — Test Email",
      html: "<p>This is a test email from BoliPOS. Your Mailgun settings are working correctly.</p>",
    });
  }

  /**
   * Tests a tenant's submitted-or-saved configuration without persisting
   * anything. Submitted credentials take precedence; otherwise the tenant's
   * saved (decrypted) configuration is used. Never exposes secrets.
   */
  async testTenantMail(
    tenantId: string,
    to: string,
    req: { provider: "smtp" | "mailgun"; host?: string; port?: number; user?: string; pass?: string; from?: string; domain?: string; apiKey?: string },
  ) {
    if (req.provider === "mailgun") {
      let { domain, apiKey, from } = req;
      if (!domain || !apiKey) {
        const s = await this.readTenantMailSettings(tenantId);
        if (!domain) domain = s.mailgunDomain ?? undefined;
        if (!apiKey) apiKey = s.mailgunApiKey ?? undefined;
        if (!from) from = s.mailgunFrom || undefined;
      }
      if (!domain || !apiKey) throw new MailConfigError("Mailgun domain and API key are required");
      const baseUrl = process.env.MAILGUN_BASE_URL || "https://api.mailgun.net";
      await this.sendTestMailgun(to, { domain, apiKey, baseUrl, from: from || `noreply@${domain}` });
      return;
    }

    let { host, port, user, pass, from } = req;
    if (!host) {
      const s = await this.readTenantMailSettings(tenantId);
      if (!host) host = s.smtpHost ?? undefined;
      if (!port) port = s.smtpPort ?? undefined;
      if (!user) user = s.smtpUser ?? undefined;
      if (!pass) pass = s.smtpPass ?? undefined;
      if (!from) from = s.smtpFrom || undefined;
    }
    if (!host) throw new MailConfigError("SMTP host is required");
    await this.sendTestEmail(to, { host, port: port || 587, user: user || "", pass: pass || "", from: from || "noreply@localhost" });
  }

  /** Tests platform Mailgun from environment config only (platform admin). */
  async testPlatformMail(to: string) {
    const cfg = resolvePlatformConfig(process.env);
    if (!cfg) throw new MailConfigError("Platform mail is not configured");
    if (cfg.kind !== "mailgun") throw new MailConfigError("Platform provider is not Mailgun");
    await new MailgunMailProvider(cfg.apiKey, cfg.domain, cfg.baseUrl).send({
      from: cfg.from,
      to,
      subject: "BoliPOS — Platform Test Email",
      html: "<p>This is a test email from BoliPOS. Platform Mailgun is working correctly.</p>",
    });
  }

  // ─── Template system ─────────────────────────────────────

  async renderTemplate(key: string, tenantId: string | undefined, vars: Record<string, any>) {
    let def = getDefaultTemplate(key);
    let overridden = false;
    if (tenantId) {
      const override = await this.prisma.emailTemplate.findUnique({ where: { tenantId_key: { tenantId, key } } });
      if (override) {
        def = { key, label: def?.label || key, subject: override.subject, html: override.htmlBody };
        overridden = true;
      }
    }
    if (!def) return null;
    return {
      key,
      label: def.label,
      subject: interpolate(def.subject, vars),
      html: interpolate(def.html, vars),
      overridden,
    };
  }

  async listTemplates(tenantId: string) {
    const overrides = await this.prisma.emailTemplate.findMany({ where: { tenantId } });
    const overrideMap = new Map(overrides.map((o) => [o.key, o]));
    return DEFAULT_TEMPLATES.map((t) => {
      const o = overrideMap.get(t.key);
      return {
        key: t.key,
        label: t.label,
        subject: o?.subject ?? t.subject,
        html: o?.htmlBody ?? t.html,
        overridden: !!o,
        updatedAt: o?.updatedAt ?? null,
      };
    });
  }

  async saveTemplate(tenantId: string, key: string, subject: string, html: string) {
    if (!getDefaultTemplate(key)) throw new Error(`Unknown template key: ${key}`);
    return this.prisma.emailTemplate.upsert({
      where: { tenantId_key: { tenantId, key } },
      update: { subject, htmlBody: html },
      create: { tenantId, key, subject, htmlBody: html },
    });
  }

  async resetTemplate(tenantId: string, key: string) {
    return this.prisma.emailTemplate.deleteMany({ where: { tenantId, key } });
  }

  // ── Helpers ──────────────────────────────────────────────

  private platformProvider(cfg: ResolvedPlatformMailConfig): MailProvider {
    if (cfg.kind === "mailgun") {
      if (!this.platformMailgun) this.platformMailgun = new MailgunMailProvider(cfg.apiKey, cfg.domain, cfg.baseUrl);
      return this.platformMailgun;
    }
    if (!this.systemSmtp) {
      this.systemSmtp = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
      });
    }
    return new SmtpMailProvider(this.systemSmtp);
  }

  private tenantProvider(tenantId: string, cfg: ResolvedTenantMailConfig): MailProvider {
    if (cfg.kind === "mailgun") {
      let p = this.tenantMailgun.get(tenantId);
      if (!p) {
        p = new MailgunMailProvider(cfg.apiKey, cfg.domain, "https://api.mailgun.net");
        this.tenantMailgun.set(tenantId, p);
      }
      return p;
    }
    let t = this.tenantSmtp.get(tenantId);
    if (!t) {
      t = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
      });
      this.tenantSmtp.set(tenantId, t);
    }
    return new SmtpMailProvider(t);
  }

  private async readTenantMailSettings(tenantId: string): Promise<TenantMailSettings> {
    const s = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: {
        mailProvider: true, mailgunDomain: true, mailgunApiKey: true, mailgunFrom: true,
        smtpHost: true, smtpPort: true, smtpUser: true, smtpPass: true, smtpFrom: true,
      },
    });
    return {
      mailProvider: s?.mailProvider ?? null,
      mailgunDomain: s?.mailgunDomain ?? null,
      mailgunApiKey: s?.mailgunApiKey ? decryptSecret(s.mailgunApiKey) : null,
      mailgunFrom: s?.mailgunFrom ?? null,
      smtpHost: s?.smtpHost ?? null,
      smtpPort: s?.smtpPort ?? null,
      smtpUser: s?.smtpUser ?? null,
      smtpPass: s?.smtpPass ? decryptSecret(s.smtpPass) : null,
      smtpFrom: s?.smtpFrom ?? null,
    };
  }
}

export { encryptSecret, decryptSecret };
