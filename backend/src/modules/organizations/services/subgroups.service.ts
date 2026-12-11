import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SubgroupsRepository } from '../repositories/subgroups.repository';
import { MembershipsRepository } from '../repositories/memberships.repository';
import { OrganizationSubgroup } from '../entities/organization-subgroup.entity';
import { CreateSubgroupDto, UpdateSubgroupDto } from '../dto';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class SubgroupsService {
  private readonly logger = new Logger(SubgroupsService.name);

  constructor(
    private readonly subgroupsRepository: SubgroupsRepository,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async list(organizationId: string): Promise<OrganizationSubgroup[]> {
    return this.subgroupsRepository.findByOrg(organizationId);
  }

  async findByIdAndOrg(
    id: string,
    organizationId: string,
  ): Promise<OrganizationSubgroup | null> {
    return this.subgroupsRepository.findByIdAndOrg(id, organizationId);
  }

  async getMemberSubgroups(
    membershipId: string,
    organizationId: string,
  ): Promise<OrganizationSubgroup[]> {
    return this.subgroupsRepository.findMemberSubgroups(
      membershipId,
      organizationId,
    );
  }

  async getUserSubgroupIds(
    userId: string,
    organizationId: string,
  ): Promise<string[]> {
    const membership = await this.membershipsRepository.findByUserAndOrg(
      userId,
      organizationId,
    );
    if (!membership) return [];
    return this.subgroupsRepository.findMemberSubgroupIds(
      membership.id,
      organizationId,
    );
  }

  async isUserInSubgroup(
    userId: string,
    organizationId: string,
    subgroupId: string,
  ): Promise<boolean> {
    const subgroupIds = await this.getUserSubgroupIds(userId, organizationId);
    return subgroupIds.includes(subgroupId);
  }

  async findMemberUserIdsBySubgroup(
    organizationId: string,
    subgroupId: string,
  ): Promise<string[]> {
    return this.subgroupsRepository.findUserIdsBySubgroup(
      organizationId,
      subgroupId,
    );
  }

  async findUserSubgroupsAcrossOrgs(userId: string) {
    return this.subgroupsRepository.findUserSubgroupsAcrossOrgs(userId);
  }

  async countMembersBySubgroupIds(
    subgroupIds: string[],
  ): Promise<Map<string, number>> {
    return this.subgroupsRepository.countMembersBySubgroupIds(subgroupIds);
  }

  async create(
    organizationId: string,
    userId: string,
    dto: CreateSubgroupDto,
  ): Promise<OrganizationSubgroup> {
    const name = dto.name.trim();
    const existing = await this.subgroupsRepository.findByNameAndOrg(
      name,
      organizationId,
    );

    if (existing) {
      throw new AppError(
        ErrorCodes.SUBGROUP_NAME_TAKEN,
        `Subgroup "${name}" already exists in this organization`,
        409,
      );
    }

    const subgroup = await this.subgroupsRepository.create({
      organizationId,
      name,
      description: dto.description?.trim() || null,
      createdBy: userId,
    });

    this.logger.log(`Subgroup created: ${subgroup.id} (${name}) in org ${organizationId}`);

    this.eventEmitter.emit(EventType.SUBGROUP_CREATED, {
      type: EventType.SUBGROUP_CREATED,
      payload: { entityId: subgroup.id, name: subgroup.name },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return subgroup;
  }

  async update(
    id: string,
    organizationId: string,
    userId: string,
    dto: UpdateSubgroupDto,
  ): Promise<OrganizationSubgroup> {
    const subgroup = await this.subgroupsRepository.findByIdAndOrg(
      id,
      organizationId,
    );
    if (!subgroup) {
      throw new AppError(
        ErrorCodes.SUBGROUP_NOT_FOUND,
        'Subgroup not found',
        404,
      );
    }

    const patch: { name?: string; description?: string | null } = {};
    if (dto.name !== undefined) {
      const nextName = dto.name.trim();
      const duplicate = await this.subgroupsRepository.findByNameAndOrg(
        nextName,
        organizationId,
      );
      if (duplicate && duplicate.id !== id) {
        throw new AppError(
          ErrorCodes.SUBGROUP_NAME_TAKEN,
          `Subgroup "${nextName}" already exists in this organization`,
          409,
        );
      }
      patch.name = nextName;
    }
    if (dto.description !== undefined) {
      patch.description = dto.description.trim() || null;
    }

    if (Object.keys(patch).length > 0) {
      await this.subgroupsRepository.update(id, organizationId, patch);

      this.eventEmitter.emit(EventType.SUBGROUP_UPDATED, {
        type: EventType.SUBGROUP_UPDATED,
        payload: { entityId: id, changes: patch },
        occurredAt: new Date(),
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    return { ...subgroup, ...patch };
  }

  async remove(
    id: string,
    organizationId: string,
    userId: string,
  ): Promise<{ message: string }> {
    const subgroup = await this.subgroupsRepository.findByIdAndOrg(
      id,
      organizationId,
    );
    if (!subgroup) {
      throw new AppError(
        ErrorCodes.SUBGROUP_NOT_FOUND,
        'Subgroup not found',
        404,
      );
    }

    await this.subgroupsRepository.delete(id, organizationId);
    this.logger.log(`Subgroup deleted: ${id} in org ${organizationId}`);

    this.eventEmitter.emit(EventType.SUBGROUP_DELETED, {
      type: EventType.SUBGROUP_DELETED,
      payload: { entityId: id, name: subgroup.name },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return { message: 'Subgroup deleted' };
  }

  async assignMemberSubgroups(
    organizationId: string,
    memberId: string,
    actorId: string,
    subgroupIds: string[],
  ): Promise<{ memberId: string; subgroups: { id: string; name: string }[] }> {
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

    const uniqueIds = [...new Set(subgroupIds)];
    const validSubgroups = await this.subgroupsRepository.findByIdsAndOrg(
      uniqueIds,
      organizationId,
    );

    if (validSubgroups.length !== uniqueIds.length) {
      throw new AppError(
        ErrorCodes.INVALID_SUBGROUP,
        'One or more subgroups do not belong to this organization',
        400,
      );
    }

    await this.subgroupsRepository.replaceMembershipSubgroups(
      membership.id,
      organizationId,
      uniqueIds,
    );

    this.eventEmitter.emit(EventType.MEMBER_SUBGROUPS_UPDATED, {
      type: EventType.MEMBER_SUBGROUPS_UPDATED,
      payload: {
        entityId: membership.id,
        userId: membership.userId,
        subgroupIds: uniqueIds,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: actorId,
    } satisfies DomainEvent);

    return {
      memberId: membership.id,
      subgroups: validSubgroups.map((s) => ({ id: s.id, name: s.name })),
    };
  }
}
