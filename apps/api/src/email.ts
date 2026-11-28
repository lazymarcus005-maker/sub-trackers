import { createTransport } from 'nodemailer';
import type { SendMailOptions } from 'nodemailer';

export type EmailMessage = {
  to: string;
  kind: 'verify' | 'password_reset';
  token: string;
  expiresAt: string;
};
export interface EmailPort {
  send(message: EmailMessage): Promise<void>;
}
export const devEmailOutbox: EmailMessage[] = [];
export class DevEmailAdapter implements EmailPort {
  async send(message: EmailMessage): Promise<void> {
    devEmailOutbox.push({ ...message });
  }
}
export class SmtpReadyEmailAdapter implements EmailPort {
  private transporter: ReturnType<typeof createTransport> | null = null;

  constructor(private readonly sendOverride?: (message: SendMailOptions) => Promise<unknown>) {}

  async send(message: EmailMessage): Promise<void> {
    const from = process.env.SMTP_FROM;
    if (!from) throw new Error('SMTP_FROM is required for production email delivery');
    const options: SendMailOptions = {
      from,
      to: message.to,
      subject:
        message.kind === 'verify'
          ? 'Verify your SubTrackers email'
          : 'Reset your SubTrackers password',
      text: `Your one-time ${message.kind === 'verify' ? 'verification' : 'password reset'} token is:\n${message.token}\n\nIt expires at ${message.expiresAt}. If you did not request this, ignore this email.`,
    };
    if (this.sendOverride) {
      await this.sendOverride(options);
      return;
    }
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT ?? 587);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error('SMTP_HOST and a valid SMTP_PORT are required for production email delivery');
    this.transporter ??= createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === 'true' || port === 465,
      ...(process.env.SMTP_USER && process.env.SMTP_PASSWORD
        ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }
        : {}),
    });
    await this.transporter.sendMail(options);
  }
}
export function createEmailAdapter(): EmailPort {
  if (process.env.NODE_ENV === 'production' || process.env.EMAIL_ADAPTER === 'smtp')
    return new SmtpReadyEmailAdapter();
  return new DevEmailAdapter();
}
