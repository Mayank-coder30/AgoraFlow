import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, Repository } from 'typeorm';
import { Proposal } from '../entities/proposal.entity';
import { ListProposalsDto } from '../dto';
import { ProposalStage, Role } from '../../../shared/enums';

import { escapeLike } from '../../../shared/utils/sql.util';

export interface ProposalQueryAccessContext {
  userId: string;
  role: string;
  memberSubgroupIds: string[];
}

@Injectable()
export class ProposalsRepository {
  constructor(
    @InjectRepository(Proposal)
    private readonly repo: Repository<Proposal>,
  ) {}

  async create(data: Partial<Proposal>, manager?: EntityManager): Promise<Proposal> {
    const repository = manager ? manager.getRepository(Proposal) : this.repo;
    const entity = repository.create(data);
    return repository.save(entity);
  }

  async findByOrg(
    organizationId: string,
    filters: ListProposalsDto,
    access: ProposalQueryAccessContext,
  ): Promise<[Proposal[], number]> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;

    const qb = this.repo
      .createQueryBuilder('proposal')
      .leftJoin('proposal.creator', 'creator')
      .addSelect([
        'creator.id',
        'creator.email',
        'creator.firstName',
        'creator.lastName',
      ])
      .leftJoin('proposal.subgroup', 'subgroup')
      .addSelect(['subgroup.id', 'subgroup.name'])
      .where('proposal.organizationId = :organizationId', { organizationId })
      .andWhere(
        new Brackets((draftQb) => {
          draftQb
            .where('proposal.stage != :draftStage', {
              draftStage: ProposalStage.DRAFT,
            })
            .orWhere('proposal.creatorId = :viewerId', {
              viewerId: access.userId,
            });
        }),
      );

    if (access.role !== Role.ADMIN) {
      qb.andWhere(
        new Brackets((subQb) => {
          subQb.where('proposal.subgroupId IS NULL');
          if (access.memberSubgroupIds.length > 0) {
            subQb.orWhere('proposal.subgroupId IN (:...memberSubgroupIds)', {
              memberSubgroupIds: access.memberSubgroupIds,
            });
          }
        }),
      );
    }

    if (filters.stage) {
      qb.andWhere('proposal.stage = :stage', { stage: filters.stage });
    }
    if (filters.subgroupId) {
      qb.andWhere('proposal.subgroupId = :subgroupId', {
        subgroupId: filters.subgroupId,
      });
    }
    if (filters.priorityLevel) {
      qb.andWhere('proposal.priorityLevel = :priorityLevel', {
        priorityLevel: filters.priorityLevel,
      });
    }
    if (filters.mine) {
      qb.andWhere('proposal.creatorId = :mineUserId', {
        mineUserId: access.userId,
      });
    }
    if (filters.search?.trim()) {
      const pattern = `%${escapeLike(filters.search.trim())}%`;
      qb.andWhere(
        new Brackets((searchQb) => {
          searchQb
            .where("proposal.title ILIKE :pattern ESCAPE '\\'", { pattern })
            .orWhere("proposal.description ILIKE :pattern ESCAPE '\\'", {
              pattern,
            });
        }),
      );
    }

    qb.orderBy('proposal.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    return qb.getManyAndCount();
  }

  async findByIdAndOrg(
    id: string,
    organizationId: string,
    manager?: EntityManager,
  ): Promise<Proposal | null> {
    const repository = manager ? manager.getRepository(Proposal) : this.repo;
    return repository
      .createQueryBuilder('proposal')
      .leftJoin('proposal.creator', 'creator')
      .addSelect([
        'creator.id',
        'creator.email',
        'creator.firstName',
        'creator.lastName',
      ])
      .leftJoin('proposal.decider', 'decider')
      .addSelect([
        'decider.id',
        'decider.email',
        'decider.firstName',
        'decider.lastName',
      ])
      .leftJoin('proposal.subgroup', 'subgroup')
      .addSelect(['subgroup.id', 'subgroup.name'])
      .where('proposal.id = :id', { id })
      .andWhere('proposal.organizationId = :organizationId', { organizationId })
      .getOne();
  }

  async update(
    id: string,
    organizationId: string,
    patch: Partial<Proposal>,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager ? manager.getRepository(Proposal) : this.repo;
    await repository.update({ id, organizationId }, patch);
  }

  async softDelete(
    id: string,
    organizationId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager ? manager.getRepository(Proposal) : this.repo;
    await repository.softDelete({ id, organizationId });
  }

  async findExpiredActiveVotingIds(limit = 100): Promise<string[]> {
    const rows = await this.repo
      .createQueryBuilder('proposal')
      .select('proposal.id', 'id')
      .where('proposal.stage = :stage', { stage: ProposalStage.VOTING })
      .andWhere('proposal.votingEndsAt IS NOT NULL')
      .andWhere('proposal.votingEndsAt <= NOW()')
      .orderBy('proposal.votingEndsAt', 'ASC')
      .limit(limit)
      .getRawMany<{ id: string }>();
    return rows.map((r) => r.id);
  }

  async closeExpiredVotingAtomic(
    id: string,
    manager: EntityManager,
  ): Promise<{
    id: string;
    organizationId: string;
    subgroupId: string | null;
    creatorId: string;
    title: string;
    votingEndsAt: Date | null;
  } | null> {
    const raw = await manager.query(
      `UPDATE "proposals"
       SET "stage" = $1, "updated_at" = now()
       WHERE "id" = $2
         AND "stage" = $3
         AND "voting_ends_at" IS NOT NULL
         AND "voting_ends_at" <= now()
         AND "deleted_at" IS NULL
       RETURNING
         "id",
         "organization_id" AS "organizationId",
         "subgroup_id" AS "subgroupId",
         "creator_id" AS "creatorId",
         "title",
         "voting_ends_at" AS "votingEndsAt"`,
      [ProposalStage.REVIEW, id, ProposalStage.VOTING],
    );

    const rows = Array.isArray(raw?.[0])
      ? raw[0]
      : Array.isArray(raw)
        ? raw
        : [];
    return rows[0] ?? null;
  }
}
