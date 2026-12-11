import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ProposalComment } from '../entities/proposal-comment.entity';

@Injectable()
export class CommentsRepository {
  constructor(
    @InjectRepository(ProposalComment)
    private readonly repo: Repository<ProposalComment>,
  ) {}

  async create(
    data: Partial<ProposalComment>,
    manager?: EntityManager,
  ): Promise<ProposalComment> {
    const repository = manager
      ? manager.getRepository(ProposalComment)
      : this.repo;
    const entity = repository.create(data);
    return repository.save(entity);
  }

  async findByProposalAndOrg(
    proposalId: string,
    organizationId: string,
    page = 1,
    limit = 50,
  ): Promise<[ProposalComment[], number]> {
    return this.repo
      .createQueryBuilder('comment')
      .leftJoin('comment.author', 'author')
      .addSelect([
        'author.id',
        'author.email',
        'author.firstName',
        'author.lastName',
      ])
      .where('comment.proposalId = :proposalId', { proposalId })
      .andWhere('comment.organizationId = :organizationId', { organizationId })
      .orderBy('comment.createdAt', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
  }

  async findByIdAndProposalAndOrg(
    id: string,
    proposalId: string,
    organizationId: string,
    manager?: EntityManager,
  ): Promise<ProposalComment | null> {
    const repository = manager
      ? manager.getRepository(ProposalComment)
      : this.repo;
    return repository
      .createQueryBuilder('comment')
      .leftJoin('comment.author', 'author')
      .addSelect([
        'author.id',
        'author.email',
        'author.firstName',
        'author.lastName',
      ])
      .where('comment.id = :id', { id })
      .andWhere('comment.proposalId = :proposalId', { proposalId })
      .andWhere('comment.organizationId = :organizationId', { organizationId })
      .getOne();
  }

  async update(
    id: string,
    organizationId: string,
    patch: Partial<ProposalComment>,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager
      ? manager.getRepository(ProposalComment)
      : this.repo;
    await repository.update({ id, organizationId }, patch);
  }

  async softDelete(
    id: string,
    organizationId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager
      ? manager.getRepository(ProposalComment)
      : this.repo;
    await repository.softDelete({ id, organizationId });
  }

  async findRecentTextsForAi(
    proposalId: string,
    organizationId: string,
    limit = 100,
  ): Promise<{ content: string; sentiment: string; createdAt: Date }[]> {
    return this.repo
      .createQueryBuilder('comment')
      .select(['comment.content', 'comment.sentiment', 'comment.createdAt'])
      .where('comment.proposalId = :proposalId', { proposalId })
      .andWhere('comment.organizationId = :organizationId', { organizationId })
      .orderBy('comment.createdAt', 'DESC')
      .take(limit)
      .getMany();
  }
}
