import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { randomBytes, createHash } from 'crypto';
import { InvitesRepository } from '../repositories/invites.repository';
import { MembershipsService } from './memberships.service';
import { OrganizationsRepository } from '../repositories/organizations.repository';
import { CreateInviteDto, AcceptInviteDto, CreateShareInviteDto } from '../dto';
import { Membership } from '../entities/membership.entity';
import { RequestContext } from '../../../shared/interfaces';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';
import {
  INVITE_TOKEN_TTL_HOURS,
  SHARE_INVITE_DEFAULT_MAX_USES,
  SHARE_INVITE_TTL_DAYS,
} from '../../../shared/constants';
import { UsersService } from '../../users/services/users.service';
import { MailService } from '../../mail/mail.service';
import { SubscriptionService } from '../../billing/services/subscription.service';

@Injectable()
export class InvitesService {
  private readonly logger = new Logger(InvitesService.name);

  constructor(
    private readonly invitesRepository: InvitesRepository,
    private readonly membershipsService: MembershipsService,
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly usersService: UsersService,
    private readonly mailService: MailService,
    @Inject(forwardRef(() => SubscriptionService))
    private readonly subscriptionService: SubscriptionService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
  ) {}

  async listPendingInvites(organizationId: string) {
    const rows = await this.invitesRepository.findPendingByOrganization(
      organizationId,
    );
    return rows.map((inv) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      maxUses: inv.maxUses,
      usesCount: inv.usesCount,
      isShareLink: inv.email === null,
      expiresAt: inv.expiresAt.toISOString(),
      createdAt: inv.createdAt.toISOString(),
    }));
  }

  async createInvite(
    ctx: RequestContext,
    dto: CreateInviteDto,
  ): Promise<{ emailSent: boolean }> {
    const orgId = ctx.organizationId!;
    const email = dto.email.trim().toLowerCase();
    const role = dto.role ?? Role.MEMBER;

    // Prevent inviting someone who is already a member
    const existingUser = await this.usersService.findByEmail(email);
    if (existingUser) {
      const existingMembership = await this.membershipsService.getMembership(
        existingUser.id,
        orgId,
      );
      if (existingMembership) {
        throw new AppError(
          ErrorCodes.ALREADY_MEMBER,
          'This user is already a member of the organization',
          409,
        );
      }
    }

    const existing = await this.invitesRepository.findActiveByEmailAndOrg(
      email,
      orgId,
    );
    if (existing) {
      throw new AppError(
        ErrorCodes.INVITE_ALREADY_USED,
        'An active invite already exists for this email in this organization',
        409,
      );
    }

    // Revoke any expired unused invite rows for this email so partial unique index never conflicts
    await this.invitesRepository.revokeExpiredByEmailAndOrg(email, orgId);

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(
      Date.now() + INVITE_TOKEN_TTL_HOURS * 60 * 60 * 1000,
    );

    const invite = await this.invitesRepository.create({
      organizationId: orgId,
      email,
      tokenHash,
      role,
      maxUses: 1,
      expiresAt,
      createdBy: ctx.userId,
    });

    this.logger.log(`Invite created for org ${orgId} by ${ctx.userId}`);

    this.eventEmitter.emit(EventType.INVITE_CREATED, {
      type: EventType.INVITE_CREATED,
      payload: { entityId: invite.id, email, role },
      occurredAt: new Date(),
      organizationId: orgId,
      triggeredBy: ctx.userId,
    } satisfies DomainEvent);

    const [creator, org] = await Promise.all([
      this.usersService.findById(ctx.userId),
      this.organizationsRepository.findById(orgId),
    ]);

    let emailSent = false;
    try {
      const sent = await this.mailService.sendInvitationEmail({
        recipientEmail: email,
        organizationName: org?.name || 'your organization',
        inviterName: creator
          ? `${creator.firstName} ${creator.lastName}`
          : undefined,
        role,
        inviteToken: rawToken,
      });
      emailSent = sent !== false;
      if (!emailSent) {
        this.logger.warn(
          `Invitation created for ${email} in org ${orgId}, but SMTP is not configured so email was not delivered`,
        );
      }
    } catch (err) {
      this.logger.error(
        `Failed to send invite email: ${err instanceof Error ? err.message : err}`,
      );
    }

    return { emailSent };
  }

  async createShareLink(ctx: RequestContext, dto: CreateShareInviteDto) {
    const orgId = ctx.organizationId!;
    const role = dto.role ?? Role.MEMBER;
    const maxUses = dto.maxUses ?? SHARE_INVITE_DEFAULT_MAX_USES;
    const ttlDays = dto.expiresInDays ?? SHARE_INVITE_TTL_DAYS;

    await this.invitesRepository.revokeActiveShareLinks(orgId);

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

    const invite = await this.invitesRepository.create({
      organizationId: orgId,
      email: null,
      tokenHash,
      role,
      maxUses,
      expiresAt,
      createdBy: ctx.userId,
    });

    this.logger.log(`Shareable invite link generated for org ${orgId} by ${ctx.userId}`);

    this.eventEmitter.emit(EventType.INVITE_CREATED, {
      type: EventType.INVITE_CREATED,
      payload: { entityId: invite.id, role, maxUses, isShareLink: true },
      occurredAt: new Date(),
      organizationId: orgId,
      triggeredBy: ctx.userId,
    } satisfies DomainEvent);

    return {
      id: invite.id,
      token: rawToken,
      role: invite.role,
      maxUses: invite.maxUses,
      usesCount: invite.usesCount,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  async revokeInvite(
    ctx: RequestContext,
    inviteId: string,
  ): Promise<{ message: string }> {
    const orgId = ctx.organizationId!;
    const invite = await this.invitesRepository.findByIdAndOrganization(
      inviteId,
      orgId,
    );

    if (!invite) {
      throw new AppError(ErrorCodes.INVITE_NOT_FOUND, 'Invite not found', 404);
    }

    if (invite.usedAt) {
      throw new AppError(
        ErrorCodes.INVITE_ALREADY_USED,
        'Cannot revoke an invite that has already been used',
        409,
      );
    }

    await this.invitesRepository.revokeByIdAndOrg(invite.id, orgId);

    this.eventEmitter.emit(EventType.INVITE_REVOKED, {
      type: EventType.INVITE_REVOKED,
      payload: { entityId: invite.id, email: invite.email },
      occurredAt: new Date(),
      organizationId: orgId,
      triggeredBy: ctx.userId,
    } satisfies DomainEvent);

    return { message: 'Invitation revoked' };
  }

  /** Same invite row: refresh token + expiry and send email again (no new DB row). */
  async resendInvite(
    ctx: RequestContext,
    inviteId: string,
  ): Promise<{ emailSent: boolean }> {
    const orgId = ctx.organizationId!;
    const invite = await this.invitesRepository.findByIdAndOrganization(
      inviteId,
      orgId,
    );

    if (!invite) {
      throw new AppError(ErrorCodes.INVITE_NOT_FOUND, 'Invite not found', 404);
    }

    if (invite.revokedAt) {
      throw new AppError(
        ErrorCodes.INVITE_REVOKED,
        'This invite has been revoked',
        400,
      );
    }

    if (invite.usedAt) {
      throw new AppError(
        ErrorCodes.INVITE_ALREADY_USED,
        'This invite has already been accepted',
        409,
      );
    }

    if (invite.expiresAt <= new Date()) {
      throw new AppError(
        ErrorCodes.INVITE_EXPIRED,
        'This invite has expired. Send a new invitation instead.',
        400,
      );
    }

    if (!invite.email) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        'Cannot resend an invite without an email address',
        400,
      );
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(
      Date.now() + INVITE_TOKEN_TTL_HOURS * 60 * 60 * 1000,
    );

    await this.invitesRepository.updateInviteToken(invite.id, {
      tokenHash,
      expiresAt,
    });

    const [creator, org] = await Promise.all([
      this.usersService.findById(ctx.userId),
      this.organizationsRepository.findById(orgId),
    ]);

    let emailSent = false;
    try {
      await this.mailService.sendInvitationEmail({
        recipientEmail: invite.email,
        organizationName: org?.name || 'your organization',
        inviterName: creator
          ? `${creator.firstName} ${creator.lastName}`
          : undefined,
        role: invite.role,
        inviteToken: rawToken,
      });
      emailSent = true;
    } catch (err) {
      this.logger.error(
        `Failed to resend invite email: ${err instanceof Error ? err.message : err}`,
      );
    }

    return { emailSent };
  }

  async validateInvite(rawToken: string) {
    const tokenHash = this.hashToken(rawToken);
    const invite = await this.invitesRepository.findValidByTokenHash(tokenHash);

    if (!invite) {
      throw new AppError(
        ErrorCodes.INVITE_NOT_FOUND,
        'Invalid, expired, revoked, or already used invite token',
        400,
      );
    }

    return {
      organizationName: invite.organization?.name ?? 'Unknown',
      email: invite.email ?? null,
      role: invite.role,
    };
  }

  async acceptInvite(
    userId: string,
    userEmail: string,
    dto: AcceptInviteDto,
  ): Promise<Membership> {
    const tokenHash = this.hashToken(dto.token);
    const invite = await this.invitesRepository.findValidByTokenHash(tokenHash);

    if (!invite) {
      throw new AppError(
        ErrorCodes.INVITE_NOT_FOUND,
        'Invalid, expired, revoked, or already used invite token',
        400,
      );
    }

    // If invite targets a specific email, enforce match
    if (invite.email && invite.email !== userEmail.toLowerCase()) {
      throw new AppError(
        ErrorCodes.INVITE_NOT_FOUND,
        'This invite was not issued to your email address',
        403,
      );
    }

    // Enforce plan member limits even when joining via multi-use share link
    const entitlements = await this.subscriptionService.getEntitlements(
      invite.organizationId,
    );
    if (!entitlements.isActive) {
      throw new AppError(
        ErrorCodes.SUBSCRIPTION_INACTIVE,
        'This organization subscription is not active',
        403,
      );
    }
    if (entitlements.usage.members >= entitlements.maxMembers) {
      throw new AppError(
        ErrorCodes.PLAN_LIMIT_EXCEEDED,
        'This organization has reached its plan member limit',
        403,
      );
    }

    // Atomic: check membership + consume invite slot + create membership
    const membership = await this.dataSource.transaction(async (manager) => {
      const existing = await manager.findOne(Membership, {
        where: { userId, organizationId: invite.organizationId },
      });

      if (existing) {
        throw new AppError(
          ErrorCodes.ALREADY_MEMBER,
          'User is already a member of this organization',
          409,
        );
      }

      const updateResult = await manager.query(
        `UPDATE "invites"
         SET "uses_count" = "uses_count" + 1,
             "used_at" = CASE WHEN "uses_count" + 1 >= "max_uses" THEN NOW() ELSE NULL END
         WHERE "id" = $1
           AND "used_at" IS NULL
           AND "revoked_at" IS NULL
           AND "expires_at" > NOW()
           AND "uses_count" < "max_uses"
         RETURNING "id"`,
        [invite.id],
      );

      const updatedRows = Array.isArray(updateResult[0])
        ? updateResult[0]
        : updateResult;
      if (!updatedRows?.length) {
        throw new AppError(
          ErrorCodes.INVITE_LIMIT_REACHED,
          'This invite has reached its usage limit or expired',
          409,
        );
      }

      const newMembership = manager.create(Membership, {
        userId,
        organizationId: invite.organizationId,
        role: invite.role,
      });

      return manager.save(newMembership);
    });

    const user = await this.usersService.findById(userId);
    if (user && !user.currentOrganizationId) {
      await this.usersService.updateCurrentOrg(userId, invite.organizationId);
    }

    this.logger.log(
      `Invite accepted: user ${userId} joined org ${invite.organizationId}`,
    );

    this.eventEmitter.emit(EventType.MEMBER_JOINED, {
      type: EventType.MEMBER_JOINED,
      payload: { entityId: membership.id, userId, role: invite.role },
      occurredAt: new Date(),
      organizationId: invite.organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return membership;
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
