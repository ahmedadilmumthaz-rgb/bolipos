// Centralized email templates. Defaults live here; tenants can override via
// EmailTemplate rows (key -> subject/htmlBody) stored per tenant.

export interface EmailTemplateDef {
  key: string;
  label: string;
  subject: string;
  html: string;
}

function layout(title: string, bodyHtml: string): string {
  const baseUrl = (process.env.FRONTEND_URL || "https://pos.boliflow.com").replace(/\/$/, "");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;padding:24px}
.container{max-width:520px;margin:auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.header{background:#4A4DF9;padding:24px;text-align:center}
.header img{display:block;margin:0 auto 10px;border-radius:12px}
.header h1{color:#fff;font-size:20px;font-weight:700}
.body{padding:32px}
.body h2{font-size:18px;font-weight:700;color:#0f172a;margin-bottom:8px}
.body p{color:#475569;font-size:14px;line-height:1.7;margin-bottom:12px}
.btn{display:inline-block;background:#4A4DF9;color:#fff;text-decoration:none;padding:12px 28px;border-radius:10px;font-weight:600;font-size:14px;margin:12px 0}
.footer{text-align:center;padding:20px;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8}
@media(prefers-color-scheme:dark){body{background:#0f172a}.container{background:#1e293b}.body h2{color:#f1f5f9}.body p{color:#94a3b8}.footer{border-color:#334155;color:#64748b}}
</style></head><body><div class="container">
<div class="header"><img src="${baseUrl}/icons/icon-192.png" alt="BoliPOS" width="48" height="48" /><h1>${title}</h1></div><div class="body">${bodyHtml}</div>
<div class="footer"><p>BoliPOS — Run your whole business in one place</p></div>
</div></body></html>`;
}

export const DEFAULT_TEMPLATES: EmailTemplateDef[] = [
  {
    key: "welcome",
    label: "Welcome / Email verification",
    subject: "Welcome to BoliPOS — {{storeName}}",
    html: layout("Welcome to BoliPOS", `
      <h2>Hi {{name}},</h2>
      <p>Your store <strong>{{storeName}}</strong> has been created and is ready to use.</p>
      <p>Store ID: <strong>{{storeId}}</strong></p>
      <p>Please verify your email address:</p>
      <p style="text-align:center"><a href="{{verificationLink}}" class="btn">Verify Email Address</a></p>`),
  },
  {
    key: "user-invite",
    label: "User added (team invite)",
    subject: "You've been added to {{storeName}} on BoliPOS",
    html: layout("You've been added to BoliPOS", `
      <h2>Hi {{name}},</h2>
      <p><strong>{{addedBy}}</strong> has added you to <strong>{{storeName}}</strong> as <strong>{{role}}</strong>.</p>
      <p>Use these details to sign in:</p>
      <p>
        Store name: <strong>{{storeName}}</strong><br/>
        Store ID: <strong>{{storeId}}</strong><br/>
        Outlet: <strong>{{outletName}}</strong><br/>
        Outlet code: <strong>{{outletCode}}</strong><br/>
        Email: <strong>{{email}}</strong>
      </p>
      <p style="text-align:center"><a href="{{loginUrl}}" class="btn">Sign in to BoliPOS</a></p>
      <p>Use the password shared with you by {{addedBy}} to sign in.</p>`),
  },
  {
    key: "trial-started",
    label: "Trial started",
    subject: "Your {{trialDays}}-day trial has started",
    html: layout("Trial started", `<h2>Hi {{name}},</h2><p>Your {{trialDays}}-day free trial of BoliPOS has started. Explore everything and reach out if you need help.</p>`),
  },
  {
    key: "trial-expiring",
    label: "Trial expiring",
    subject: "Your trial expires in {{daysLeft}} day(s)",
    html: layout("Trial expiring", `<h2>Hi {{name}},</h2><p>Your trial expires in <strong>{{daysLeft}} day(s)</strong>. Upgrade to keep access to your data and features.</p><p style="text-align:center"><a href="{{billingUrl}}" class="btn">Upgrade now</a></p>`),
  },
  {
    key: "trial-expired",
    label: "Trial expired",
    subject: "Your trial has expired",
    html: layout("Trial expired", `<h2>Hi {{name}},</h2><p>Your trial has expired. Upgrade to continue using BoliPOS.</p><p style="text-align:center"><a href="{{billingUrl}}" class="btn">Upgrade</a></p>`),
  },
  {
    key: "subscription-approved",
    label: "Subscription approved",
    subject: "Your subscription is active — {{planName}}",
    html: layout("Subscription activated", `<h2>Hi {{name}},</h2><p>Your <strong>{{planName}}</strong> subscription is now active. Invoice: <strong>{{invoiceNumber}}</strong>.</p>`),
  },
  {
    key: "password-reset",
    label: "Password reset",
    subject: "Reset your BoliPOS password",
    html: layout("Password reset", `<h2>Hi {{name}},</h2><p>Click below to reset your password. This link expires shortly.</p><p style="text-align:center"><a href="{{resetLink}}" class="btn">Reset password</a></p>`),
  },
  {
    key: "supplier-invite",
    label: "Supplier portal invite",
    subject: "You've been invited to the BoliPOS supplier portal",
    html: layout("Supplier portal invite", `<h2>Hi {{name}},</h2><p><strong>{{storeName}}</strong> has invited you to their supplier portal.</p><p style="text-align:center"><a href="{{portalUrl}}" class="btn">Open supplier portal</a></p>`),
  },
  {
    key: "rfq-invitation",
    label: "RFQ invitation",
    subject: "Request for quote — {{rfqNumber}}",
    html: layout("Request for quote", `<h2>Hi {{name}},</h2><p><strong>{{storeName}}</strong> has invited you to quote on <strong>{{rfqNumber}}</strong>.</p><p style="text-align:center"><a href="{{portalUrl}}" class="btn">View &amp; respond</a></p>`),
  },
  {
    key: "purchase-order",
    label: "Purchase order sent",
    subject: "Purchase order {{poNumber}} from {{storeName}}",
    html: layout("Purchase order", `<h2>Hi {{name}},</h2><p>A purchase order <strong>{{poNumber}}</strong> has been issued by {{storeName}}.</p>`),
  },
  {
    key: "overdue-reminder",
    label: "Overdue invoice reminder",
    subject: "Reminder: overdue balance of {{amount}}",
    html: layout("Payment reminder", `<h2>Hi {{name}},</h2><p>Your account has an overdue balance of <strong>{{amount}}</strong>. Please arrange payment at your earliest convenience.</p>`),
  },
  {
    key: "credit-warning",
    label: "Credit limit warning",
    subject: "Credit limit warning",
    html: layout("Credit limit warning", `<h2>Hi {{name}},</h2><p>Your account has reached its credit limit of <strong>{{creditLimit}}</strong> with an outstanding balance of <strong>{{outstanding}}</strong>.</p>`),
  },
];

export function getDefaultTemplate(key: string): EmailTemplateDef | undefined {
  return DEFAULT_TEMPLATES.find((t) => t.key === key);
}

export function interpolate(html: string, vars: Record<string, any>): string {
  return html.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => {
    const v = vars[k];
    return v == null ? "" : String(v);
  });
}
