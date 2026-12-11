import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { invitationTemplate } from './templates/invitation';
import { taskAssignedTemplate } from './templates/task-assigned';
import { verifyEmailTemplate } from './templates/verify-email';
import { passwordResetTemplate } from './templates/password-reset';
import { invoiceFailedTemplate } from './templates/invoice-failed';
import { proposalAlertTemplate } from './templates/proposal-alert';

export interface InvitationEmailData {
  recipientEmail: string;
  recipientName?: string;
  organizationName: string;
  inviterName?: string;
  role: string;
  inviteToken: string;
}

export interface TaskAssignedEmailData {
  recipientEmail: string;
  recipientName?: string;
  taskTitle: string;
  taskDescription?: string;
  projectName?: string;
  dueDate?: string;
  priority: string;
  assignerName?: string;
  organizationName: string;
  taskId: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter;
  private readonly from: string;
  private readonly frontendUrl: string;
  private readonly enabled: boolean;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('mail.host', 'localhost');
    const port = this.configService.get<number>('mail.port', 587);
    const secure = this.configService.get<boolean>('mail.secure', false);
    const user = this.configService.get<string>('mail.user', '');
    const pass = this.configService.get<string>('mail.pass', '');
    this.from = this.configService.get<string>('mail.from', 'AgoraFlow <noreply@agoraflow.io>');
    this.frontendUrl = this.configService.get<string>('mail.frontendUrl', 'http://localhost:3001');

    this.enabled = (!!user && !!pass) || port === 1025;

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      ...(this.enabled ? { auth: { user, pass } } : {}),
    });

    if (!this.enabled) {
      this.logger.warn('SMTP credentials not configured — emails will be logged but not sent');
    }
  }

  isConfigured(): boolean {
    return this.enabled;
  }

  async sendInvitationEmail(data: InvitationEmailData): Promise<boolean> {
    const inviteUrl = `${this.frontendUrl}/invite/${data.inviteToken}`;
    const { html, text } = invitationTemplate({
      ...data,
      inviteUrl,
    });

    return this.send({
      to: data.recipientEmail,
      subject: `You've been invited to ${data.organizationName} on AgoraFlow`,
      html,
      text,
    });
  }

  async sendVerifyEmail(data: {
    to: string;
    firstName: string;
    token: string;
  }): Promise<void> {
    const verifyUrl = `${this.frontendUrl}/auth/verify-email?token=${encodeURIComponent(data.token)}`;
    const { html, text } = verifyEmailTemplate({
      firstName: data.firstName,
      verifyUrl,
    });
    await this.send({
      to: data.to,
      subject: 'Verify your AgoraFlow account',
      html,
      text,
    });
  }

  async sendPasswordResetEmail(data: { to: string; token: string }): Promise<void> {
    const resetUrl = `${this.frontendUrl}/auth/reset-password?token=${encodeURIComponent(data.token)}`;
    const { html, text } = passwordResetTemplate({ resetUrl });
    await this.send({
      to: data.to,
      subject: 'Reset your AgoraFlow password',
      html,
      text,
    });
  }

  async sendTaskAssignedEmail(data: TaskAssignedEmailData): Promise<void> {
    const taskUrl = `${this.frontendUrl}/tasks`;
    const { html, text } = taskAssignedTemplate({
      ...data,
      taskUrl,
    });

    await this.send({
      to: data.recipientEmail,
      subject: `Task assigned: ${data.taskTitle}`,
      html,
      text,
    });
  }

  async sendInvoiceFailedEmail(data: {
    recipientEmail: string;
    recipientName?: string;
    organizationName: string;
    amountFormatted?: string;
    gracePeriodEndFormatted: string;
  }): Promise<void> {
    const billingUrl = `${this.frontendUrl}/billing`;
    const { html, text } = invoiceFailedTemplate({
      ...data,
      billingUrl,
    });

    await this.send({
      to: data.recipientEmail,
      subject: `Action required: Payment failed for ${data.organizationName}`,
      html,
      text,
    });
  }

  async sendProposalAlertEmail(data: {
    recipientEmail: string;
    recipientName?: string;
    organizationName: string;
    headline: string;
    proposalTitle: string;
    summaryLine: string;
    ctaLabel: string;
    proposalId: string;
    projectId?: string;
  }): Promise<void> {
    const ctaUrl = data.projectId
      ? `${this.frontendUrl}/projects/${data.projectId}`
      : `${this.frontendUrl}/proposals/${data.proposalId}`;
    const { html, text } = proposalAlertTemplate({
      recipientName: data.recipientName,
      organizationName: data.organizationName,
      headline: data.headline,
      proposalTitle: data.proposalTitle,
      summaryLine: data.summaryLine,
      ctaLabel: data.ctaLabel,
      ctaUrl,
    });

    await this.send({
      to: data.recipientEmail,
      subject: `[${data.organizationName}] ${data.headline}: ${data.proposalTitle}`,
      html,
      text,
    });
  }

  private async send(options: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<boolean> {
    try {
      if (!this.enabled) {
        this.logger.log(`[Email Preview] To: ${options.to} | Subject: ${options.subject}`);
        this.logger.debug(`[Email Text] ${options.text}`);
        return false;
      }

      await this.transporter.sendMail({
        from: this.from,
        ...options,
      });

      this.logger.log(`Email sent to ${options.to}: ${options.subject}`);
      return true;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error(`Failed to send email to ${options.to}: ${err.message}`, err.stack);
      throw err;
    }
  }
}
