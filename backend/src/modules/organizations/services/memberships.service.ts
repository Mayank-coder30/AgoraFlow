import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { MembershipsRepository } from '../repositories/memberships.repository';
import { SubgroupsRepository } from '../repositories/subgroups.repository';
import { UsersService } from '../../users/services/users.service';
import { Membership } from '../entities/membership.entity';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class MembershipsService {
  private readonly logger = new Logger(MembershipsService.name);

  constructor(
    private readonly membershipsRepository: MembershipsRepository,
    private readonly subgroupsRepository: SubgroupsRepository,
    private readonly usersService: UsersService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async createMembership(
    userId: string,
    organizationId: string,
    role: string,
  ): Promise<Membership> {
    const existing = await this.membershipsRepository.findByUserAndOrg(
      userId,
      organizationId,
    );

    if (existing) {
      throw new AppError(
        ErrorCodes.ALREADY_MEMBER,
        'User is already a member of this organization',
        409,
      );
    }

    const membership = await this.membershipsRepository.create({
      userId,
      organizationId,
      role,
    });

    this.logger.log(
      `Membership created: user ${userId} → org ${organizationId} (${role})`,
    );

    return membership;
  }

  async getMembership(
    userId: string,
    organizationId: string,
  ): Promise<Membership | null> {
    return this.membershipsRepository.findByUserAndOrg(
      userId,
      organizationId,
    );
  }

  async listUserMemberships(userId: string): Promise<Membership[]> {
    return this.membershipsRepository.findByUserId(userId);
  }

  async countOrgMembers(organizationId: string): Promise<number> {
    return this.membershipsRepository.countMembers(organizationId);
  }

  async countByOrganizationIds(orgIds: string[]): Promise<Map<string, number>> {
    return this.membershipsRepository.countByOrganizationIds(orgIds);
  }

  async findUserIdsByOrg(organizationId: string): Promise<string[]> {
    return this.membershipsRepository.findUserIdsByOrg(organizationId);
  }

  async listOrgMembers(organizationId: string) {
    const [memberships, memberSubgroups] = await Promise.all([
      this.membershipsRepository.findByOrgId(organizationId),
      this.subgroupsRepository.findMemberSubgroupsByOrg(organizationId),
    ]);

    const subgroupsByMembership = new Map<
      string,
      { id: string; name: string }[]
    >();
    for (const ms of memberSubgroups) {
      if (!ms.subgroup) continue;
      const list = subgroupsByMembership.get(ms.membershipId) ?? [];
      list.push({ id: ms.subgroup.id, name: ms.subgroup.name });
      subgroupsByMembership.set(ms.membershipId, list);
    }

    return memberships.map((m) => ({
      ...m,
      subgroups: subgroupsByMembership.get(m.id) ?? [],
    }));
  }

  async updateMemberRole(
    organizationId: string,
    memberId: string,
    actorId: string,
    role: Role,
  ) {
    const membership = await this.membershipsRepository.findByIdAndOrg(
      memberId,
      organizationId,
    );
    if (!membership) {
      throw new AppError(
        ErrorCodes.NOT_A_MEMBER,
        'Member not found in this organization',
        404,
      );
    }

    if (membership.role === role) {
      return membership;
    }

    if (membership.role === Role.ADMIN && role !== Role.ADMIN) {
      const adminCount =
        await this.membershipsRepository.countAdmins(organizationId);
      if (adminCount <= 1) {
        throw new AppError(
          ErrorCodes.LAST_ADMIN_CANNOT_BE_MODIFIED,
          'An organization must have at least one administrator',
          409,
        );
      }
    }

    const previousRole = membership.role;
    await this.membershipsRepository.updateRole(
      memberId,
      organizationId,
      role,
    );

    this.logger.log(
      `Member ${memberId} role updated: ${previousRole} → ${role} in org ${organizationId}`,
    );

    this.eventEmitter.emit(EventType.MEMBER_ROLE_UPDATED, {
      type: EventType.MEMBER_ROLE_UPDATED,
      payload: {
        entityId: memberId,
        userId: membership.userId,
        previousRole,
        role,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: actorId,
    } satisfies DomainEvent);

    return { ...membership, role };
  }

  async removeMember(
    organizationId: string,
    memberId: string,
    actorId: string,
    actorRole: string,
  ): Promise<{ message: string }> {
    const membership = await this.membershipsRepository.findByIdAndOrg(
      memberId,
      organizationId,
    );
    if (!membership) {
      throw new AppError(
        ErrorCodes.NOT_A_MEMBER,
        'Member not found in this organization',
        404,
      );
    }

    const isSelf = membership.userId === actorId;
    if (actorRole !== Role.ADMIN && !isSelf) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'Only administrators can remove other members',
        403,
      );
    }

    if (membership.role === Role.ADMIN) {
      const adminCount =
        await this.membershipsRepository.countAdmins(organizationId);
      if (adminCount <= 1) {
        throw new AppError(
          ErrorCodes.LAST_ADMIN_CANNOT_BE_MODIFIED,
          'Cannot remove the last administrator of an organization',
          409,
        );
      }
    }

    await this.membershipsRepository.deleteByIdAndOrg(memberId, organizationId);

    // If removed user's active org was this org, switch them to another org or null
    const targetUser = await this.usersService.findById(membership.userId);
    if (targetUser?.currentOrganizationId === organizationId) {
      const remaining = await this.listUserMemberships(membership.userId);
      await this.usersService.updateCurrentOrg(
        membership.userId,
        remaining[0]?.organizationId ?? null,
      );
    }

    this.logger.log(
      `Member removed: ${membership.userId} from org ${organizationId}`,
    );

    this.eventEmitter.emit(EventType.MEMBER_REMOVED, {
      type: EventType.MEMBER_REMOVED,
      payload: {
        entityId: memberId,
        userId: membership.userId,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: actorId,
    } satisfies DomainEvent);

    return { message: 'Member removed from organization' };
  }
}
