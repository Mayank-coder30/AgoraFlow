import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { randomBytes } from 'crypto';
import { OrganizationsRepository } from '../repositories/organizations.repository';
import { MembershipsService } from './memberships.service';
import { UsersService } from '../../users/services/users.service';
import { CreateOrganizationDto, UpdateOrgSettingsDto } from '../dto';
import { Organization } from '../entities/organization.entity';
import { Membership } from '../entities/membership.entity';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly membershipsService: MembershipsService,
    private readonly usersService: UsersService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
  ) {}

  async createOrganization(
    userId: string,
    dto: CreateOrganizationDto,
  ): Promise<Organization> {
    const name = dto.name.trim();
    const slug = await this.generateUniqueSlug(name);

    const org = await this.dataSource.transaction(async (manager) => {
      const createdOrg = manager.create(Organization, {
        name,
        slug,
        createdBy: userId,
      });
      const savedOrg = await manager.save(createdOrg);

      const membership = manager.create(Membership, {
        userId,
        organizationId: savedOrg.id,
        role: Role.ADMIN,
      });
      await manager.save(membership);

      return savedOrg;
    });

    // Set as user's current organization
    await this.usersService.updateCurrentOrg(userId, org.id);

    // Fetch creator email for billing initialization
    const creator = await this.usersService.findById(userId);

    this.logger.log(`Organization created: ${org.id} (${slug}) by ${userId}`);

    this.eventEmitter.emit(EventType.ORGANIZATION_CREATED, {
      type: EventType.ORGANIZATION_CREATED,
      payload: {
        entityId: org.id,
        organizationId: org.id,
        slug,
        orgName: org.name,
        creatorEmail: creator?.email,
      },
      occurredAt: new Date(),
      organizationId: org.id,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return org;
  }

  async findById(id: string): Promise<Organization | null> {
    return this.organizationsRepository.findById(id);
  }

  async updateSettings(
    organizationId: string,
    userId: string,
    dto: UpdateOrgSettingsDto,
  ): Promise<Organization> {
    const org = await this.organizationsRepository.findById(organizationId);
    if (!org) {
      throw new AppError(
        ErrorCodes.ORG_NOT_FOUND,
        'Organization not found',
        404,
      );
    }

    const patch: {
      name?: string;
      description?: string | null;
      restrictVotingToSubgroup?: boolean;
      defaultQuorumPercentage?: number;
      defaultApprovalThreshold?: number;
    } = {};

    if (dto.name !== undefined) {
      patch.name = dto.name.trim();
    }
    if (dto.description !== undefined) {
      patch.description = dto.description.trim() || null;
    }
    if (dto.restrictVotingToSubgroup !== undefined) {
      patch.restrictVotingToSubgroup = dto.restrictVotingToSubgroup;
    }
    if (dto.defaultQuorumPercentage !== undefined) {
      patch.defaultQuorumPercentage = dto.defaultQuorumPercentage;
    }
    if (dto.defaultApprovalThreshold !== undefined) {
      patch.defaultApprovalThreshold = dto.defaultApprovalThreshold;
    }

    if (Object.keys(patch).length > 0) {
      await this.organizationsRepository.updateSettings(organizationId, patch);

      this.eventEmitter.emit(EventType.ORGANIZATION_UPDATED, {
        type: EventType.ORGANIZATION_UPDATED,
        payload: { entityId: organizationId, changes: patch },
        occurredAt: new Date(),
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    const updated = await this.organizationsRepository.findById(organizationId);
    return updated ?? { ...org, ...patch };
  }

  async listUserOrganizations(userId: string) {
    const memberships =
      await this.membershipsService.listUserMemberships(userId);
    return memberships.map((m) => ({
      ...m.organization,
      role: m.role,
    }));
  }

  async switchOrganization(userId: string, organizationId: string) {
    const membership = await this.membershipsService.getMembership(
      userId,
      organizationId,
    );

    if (!membership) {
      throw new AppError(
        ErrorCodes.NOT_A_MEMBER,
        'Not a member of this organization',
        403,
      );
    }

    await this.usersService.updateCurrentOrg(userId, organizationId);
    return {
      message: 'Active organization switched',
      organizationId,
      role: membership.role,
    };
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const base = this.slugify(name);

    if (!(await this.organizationsRepository.slugExists(base))) {
      return base;
    }

    // Append random suffix if taken, retry up to 3 times
    for (let i = 0; i < 3; i++) {
      const suffix = randomBytes(2).toString('hex');
      const candidate = `${base}-${suffix}`;
      if (!(await this.organizationsRepository.slugExists(candidate))) {
        return candidate;
      }
    }

    throw new AppError(
      ErrorCodes.ORG_SLUG_TAKEN,
      'Unable to generate a unique slug. Please choose a different name.',
      409,
    );
  }

  private slugify(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
}
