import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({
    sendMail: jest.fn().mockResolvedValue({ messageId: 'msg-1' }),
  })),
}));

describe('MailService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns false in preview mode when SMTP credentials are empty', async () => {
    const configService = {
      get: jest.fn((key: string, fallback: unknown) => {
        const values: Record<string, unknown> = {
          'mail.host': 'smtp.gmail.com',
          'mail.port': 587,
          'mail.secure': false,
          'mail.user': '',
          'mail.pass': '',
        };
        return key in values ? values[key] : fallback;
      }),
    } as unknown as ConfigService;

    const service = new MailService(configService);
    expect(service.isConfigured()).toBe(false);

    const sent = await service.sendInvitationEmail({
      recipientEmail: 'invitee@example.com',
      organizationName: 'Acme',
      role: 'member',
      inviteToken: 'tok-123',
    });

    expect(sent).toBe(false);
    const transport = (nodemailer.createTransport as jest.Mock).mock.results[0].value;
    expect(transport.sendMail).not.toHaveBeenCalled();
  });

  it('sends via nodemailer and returns true when SMTP credentials are configured', async () => {
    const configService = {
      get: jest.fn((key: string, fallback: unknown) => {
        const values: Record<string, unknown> = {
          'mail.host': 'smtp.gmail.com',
          'mail.port': 587,
          'mail.secure': false,
          'mail.user': 'sender@gmail.com',
          'mail.pass': 'app-password',
          'mail.from': 'AgoraFlow <sender@gmail.com>',
          'mail.frontendUrl': 'http://localhost:3001',
        };
        return key in values ? values[key] : fallback;
      }),
    } as unknown as ConfigService;

    const service = new MailService(configService);
    expect(service.isConfigured()).toBe(true);

    const sent = await service.sendInvitationEmail({
      recipientEmail: 'invitee@example.com',
      organizationName: 'Acme',
      inviterName: 'Jane Doe',
      role: 'member',
      inviteToken: 'tok-123',
    });

    expect(sent).toBe(true);
    const transport = (nodemailer.createTransport as jest.Mock).mock.results[0].value;
    expect(transport.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'AgoraFlow <sender@gmail.com>',
        to: 'invitee@example.com',
      }),
    );
  });
});
