import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ProposalVote } from '../entities/proposal-vote.entity';
import { VoteType } from '../../../shared/enums';

export interface VoteTally {
  yes: number;
  no: number;
  abstain: number;
}

@Injectable()
export class VotesRepository {
  constructor(
    @InjectRepository(ProposalVote)
    private readonly repo: Repository<ProposalVote>,
  ) {}

  async findUserVote(
    proposalId: string,
    organizationId: string,
    userId: string,
    manager?: EntityManager,
  ): Promise<ProposalVote | null> {
    const repository = manager ? manager.getRepository(ProposalVote) : this.repo;
    return repository.findOne({
      where: { proposalId, organizationId, userId },
    });
  }

  async upsertVote(
    proposalId: string,
    organizationId: string,
    userId: string,
    voteType: VoteType,
    manager: EntityManager,
  ): Promise<ProposalVote> {
    const raw = await manager.query(
      `INSERT INTO "proposal_votes" ("organization_id", "proposal_id", "user_id", "vote_type")
       VALUES ($1, $2, $3, $4)
       ON CONFLICT ("proposal_id", "user_id")
       DO UPDATE SET "vote_type" = EXCLUDED."vote_type", "updated_at" = now()
       RETURNING
         "id",
         "organization_id" AS "organizationId",
         "proposal_id" AS "proposalId",
         "user_id" AS "userId",
         "vote_type" AS "voteType",
         "created_at" AS "createdAt",
         "updated_at" AS "updatedAt"`,
      [organizationId, proposalId, userId, voteType],
    );

    const rows = Array.isArray(raw?.[0])
      ? raw[0]
      : Array.isArray(raw)
        ? raw
        : [];
    return rows[0];
  }

  async aggregateCounts(
    proposalId: string,
    organizationId: string,
  ): Promise<VoteTally> {
    const rows = await this.repo
      .createQueryBuilder('vote')
      .select('vote.voteType', 'voteType')
      .addSelect('COUNT(*)::int', 'count')
      .where('vote.proposalId = :proposalId', { proposalId })
      .andWhere('vote.organizationId = :organizationId', { organizationId })
      .groupBy('vote.voteType')
      .getRawMany<{ voteType: VoteType; count: string | number }>();

    const tally: VoteTally = { yes: 0, no: 0, abstain: 0 };
    for (const row of rows) {
      const count = Number(row.count) || 0;
      if (row.voteType === VoteType.YES) tally.yes = count;
      else if (row.voteType === VoteType.NO) tally.no = count;
      else if (row.voteType === VoteType.ABSTAIN) tally.abstain = count;
    }
    return tally;
  }
}
