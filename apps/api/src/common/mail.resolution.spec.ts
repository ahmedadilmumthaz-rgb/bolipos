import { resolvePlatformConfig, resolveTenantConfig, TenantMailSettings } from "./mail.resolution";

function tenant(o: Partial<TenantMailSettings> = {}): TenantMailSettings {
  return {
    mailProvider: null,
    mailgunDomain: null,
    mailgunApiKey: null,
    mailgunFrom: null,
    smtpHost: null,
    smtpPort: null,
    smtpUser: null,
    smtpPass: null,
    smtpFrom: null,
    ...o,
  };
}

describe("resolvePlatformConfig", () => {
  it("uses Mailgun when MAILGUN_* is set", () => {
    const cfg = resolvePlatformConfig({ MAILGUN_API_KEY: "k", MAILGUN_DOMAIN: "mg.example.com", MAIL_FROM: "noreply@mg.example.com" } as any);
    expect(cfg).toMatchObject({ kind: "mailgun", apiKey: "k", domain: "mg.example.com", from: "noreply@mg.example.com" });
  });

  it("defaults baseUrl to api.mailgun.net", () => {
    const cfg = resolvePlatformConfig({ MAILGUN_API_KEY: "k", MAILGUN_DOMAIN: "d" } as any);
    expect((cfg as any).baseUrl).toBe("https://api.mailgun.net");
  });

  it("falls back to SMTP when Mailgun is absent", () => {
    const cfg = resolvePlatformConfig({ SMTP_HOST: "smtp.example.com", SMTP_PORT: "587", SMTP_USER: "u", SMTP_PASS: "p", MAIL_FROM: "noreply@example.com" } as any);
    expect(cfg).toMatchObject({ kind: "smtp", host: "smtp.example.com" });
  });

  it("returns null when nothing is configured", () => {
    expect(resolvePlatformConfig({} as any)).toBeNull();
  });
});

describe("resolveTenantConfig", () => {
  it("selects Mailgun when mailProvider=mailgun", () => {
    const cfg = resolveTenantConfig(tenant({ mailProvider: "mailgun", mailgunDomain: "mg.t.com", mailgunApiKey: "key" }));
    expect(cfg).toMatchObject({ kind: "mailgun", domain: "mg.t.com" });
  });

  it("selects SMTP when mailProvider=smtp even if Mailgun is also configured", () => {
    const cfg = resolveTenantConfig(tenant({ mailProvider: "smtp", smtpHost: "h", smtpFrom: "a@b.com", mailgunDomain: "d", mailgunApiKey: "k" }));
    expect(cfg).toMatchObject({ kind: "smtp", host: "h" });
  });

  it("auto-selects Mailgun when only Mailgun is configured", () => {
    const cfg = resolveTenantConfig(tenant({ mailgunDomain: "d", mailgunApiKey: "k" }));
    expect(cfg).toMatchObject({ kind: "mailgun" });
  });

  it("auto-selects SMTP when only SMTP is configured", () => {
    const cfg = resolveTenantConfig(tenant({ smtpHost: "h", smtpFrom: "a@b.com" }));
    expect(cfg).toMatchObject({ kind: "smtp" });
  });

  it("returns none when nothing is configured (no platform fallback)", () => {
    expect(resolveTenantConfig(tenant({}))).toEqual({ kind: "none" });
  });

  it("returns incomplete when mailProvider=mailgun but the API key is missing", () => {
    const cfg = resolveTenantConfig(tenant({ mailProvider: "mailgun", mailgunDomain: "d" }));
    expect(cfg).toMatchObject({ kind: "incomplete", provider: "mailgun", missing: ["mailgunApiKey"] });
  });

  it("returns incomplete when mailProvider=smtp but host/from are missing", () => {
    const cfg = resolveTenantConfig(tenant({ mailProvider: "smtp" }));
    expect(cfg).toMatchObject({ kind: "incomplete", provider: "smtp" });
  });

  it("resolves tenants independently (no cross-tenant credential bleed)", () => {
    const a = resolveTenantConfig(tenant({ mailgunDomain: "a.com", mailgunApiKey: "keyA" }));
    const b = resolveTenantConfig(tenant({ smtpHost: "h", smtpFrom: "b@b.com" }));
    expect(a).toMatchObject({ kind: "mailgun", domain: "a.com", apiKey: "keyA" });
    expect(b).toMatchObject({ kind: "smtp" });
  });

  it("defaults mailgun from to noreply@domain", () => {
    const cfg = resolveTenantConfig(tenant({ mailgunDomain: "d.com", mailgunApiKey: "k" }));
    expect(cfg).toMatchObject({ from: "noreply@d.com" });
  });
});
