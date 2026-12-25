import * as nodemailer from "nodemailer";

// mailgun.js v14 ships ESM with a CJS build; require() resolves to the CJS
// build under Node. Local typing avoids ESM/exports-map resolution friction.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Mailgun = require("mailgun.js");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const formData = require("form-data");

export interface MailMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
}

export interface SendResult {
  provider: "smtp" | "mailgun";
  id?: string;
}

export interface MailProvider {
  send(message: MailMessage): Promise<SendResult>;
}

export class SmtpMailProvider implements MailProvider {
  constructor(private transport: nodemailer.Transporter) {}

  async send(message: MailMessage): Promise<SendResult> {
    const info = await this.transport.sendMail({
      from: message.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
    });
    return { provider: "smtp", id: info.messageId };
  }
}

export class MailgunMailProvider implements MailProvider {
  private mg: any;

  constructor(apiKey: string, private domain: string, baseUrl: string) {
    const client = new Mailgun(formData);
    this.mg = client.client({ username: "api", key: apiKey, url: baseUrl });
  }

  async send(message: MailMessage): Promise<SendResult> {
    const res = await this.mg.messages.create(this.domain, {
      from: message.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
    });
    return { provider: "mailgun", id: res?.id };
  }
}
