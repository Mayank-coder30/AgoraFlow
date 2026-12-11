import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { GovernanceEvent } from '../entities/governance-event.entity';

@Injectable()
export class GovernanceEventsRepository {
  constructor(
    @InjectRepository(GovernanceEvent)
    private readonly repo: Repository<GovernanceEvent>,
  ) {}

  async create(
    data: {
      organizationId: string;
      proposalId: string;
      actorId: string | null;
      eventType: string;
      metadata?: Record<string, unknown>;
    },
    manager?: EntityManager,
  ): Promise<GovernanceEvent> {
    const repository = manager
      ? manager.getRepository(GovernanceEvent)
      : this.repo;
    const entity = repository.create({
      organizationId: data.organizationId,
      proposalId: data.proposalId,
      actorId: data.actorId,
      eventType: data.eventType,
      metadata: data.metadata ?? {},
    });
    return repository.save(entity);
  }

  async findByProposalAndOrg(
    proposalId: string,
    organizationId: string,
    page = 1,
    limit = 30,
  ): Promise<[GovernanceEvent[], number]> {
    return this.repo
      .createQueryBuilder('event')
      .leftJoin('event.actor', 'actor')
      .addSelect([
        'actor.id',
        'actor.email',
        'actor.firstName',
        'actor.lastName',
      ])
      .where('event.proposalId = :proposalId', { proposalId })
      .andWhere('event.organizationId = :organizationId', { organizationId })
      .orderBy('event.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
  }
}
