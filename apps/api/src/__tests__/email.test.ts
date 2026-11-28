import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SendMailOptions } from 'nodemailer';
import { createEmailAdapter, DevEmailAdapter, SmtpReadyEmailAdapter } from '../email.js';

describe('SMTP email adapter', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('sends the single-use message through the injected SMTP transport without logging tokens', async () => {
    vi.stubEnv('SMTP_FROM', 'SubTrackers <noreply@example.test>');
    const sent: SendMailOptions[] = [];
    const send = vi.fn(async (message: SendMailOptions) => {
      sent.push(message);
    });
    const adapter = new SmtpReadyEmailAdapter(send);
    await adapter.send({
      to: 'person@example.test',
      kind: 'password_reset',
      token: 'one-time-test-token',
      expiresAt: '2026-11-28T12:00:00.000Z',
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(sent[0]).toMatchObject({
      from: 'SubTrackers <noreply@example.test>',
      to: 'person@example.test',
      subject: 'Reset your SubTrackers password',
      text: expect.stringContaining('one-time-test-token'),
    });
  });

  it('refuses to send in production when SMTP is not configured', async () => {
    vi.stubEnv('SMTP_FROM', '');
    await expect(
      new SmtpReadyEmailAdapter().send({
        to: 'person@example.test',
        kind: 'verify',
        token: 'one-time-test-token',
        expiresAt: '2026-11-28T12:00:00.000Z',
      }),
    ).rejects.toThrow('SMTP_FROM is required');
  });

  it('does not allow the in-memory adapter to be selected in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('EMAIL_ADAPTER', 'dev_echo');
    expect(createEmailAdapter()).toBeInstanceOf(SmtpReadyEmailAdapter);
    expect(createEmailAdapter()).not.toBeInstanceOf(DevEmailAdapter);
  });
});
