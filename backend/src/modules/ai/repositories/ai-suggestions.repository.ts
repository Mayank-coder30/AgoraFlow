import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { ProposalAiSuggestion } from '../entities/proposal-ai-suggestion.entity';
import { AiSuggestionStatus, AiSuggestionType } from '../../../shared/enums';

@Injectable()
export class AiSuggestionsRepository {
  constructor(
    @InjectRepository(ProposalAiSuggestion)
    private readonly repo: Repository<ProposalAiSuggestion>,
    private readonly dataSource: DataSource,
  ) {}

  async saveNewSuggestion(data: {
    organizationId: string;
    proposalId: string;
    suggestionType: AiSuggestionType;
    payload: Record<string, unknown>;
    model: string;
    promptTokens: number;
    completionTokens: number;
  }): Promise<ProposalAiSuggestion> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(ProposalAiSuggestion);

      // Supersede older pending suggestions of the same type before saving a fresh one
      await repository.update(
        {
          organizationId: data.organizationId,
          proposalId: data.proposalId,
          suggestionType: data.suggestionType,
          status: AiSuggestionStatus.PENDING_REVIEW,
        },
        { status: AiSuggestionStatus.SUPERSEDED },
      );

      const created = repository.create({
        organizationId: data.organizationId,
        proposalId: data.proposalId,
        suggestionType: data.suggestionType,
        payload: data.payload,
        model: data.model,
        promptTokens: data.promptTokens,
        completionTokens: data.completionTokens,
        status: AiSuggestionStatus.PENDING_REVIEW,
      });

      return repository.save(created);
    });
  }

  async findByProposalAndOrg(
    proposalId: string,
    organizationId: string,
  ): Promise<ProposalAiSuggestion[]> {
    return this.repo.find({
      where: { proposalId, organizationId },
      order: { createdAt: 'DESC' },
    });
  }

  async findLatestPendingOrAccepted(
    proposalId: string,
    organizationId: string,
    suggestionType: AiSuggestionType,
  ): Promise<ProposalAiSuggestion | null> {
    return this.repo
      .createQueryBuilder('s')
      .where('s.proposalId = :proposalId', { proposalId })
      .andWhere('s.organizationId = :organizationId', { organizationId })
      .andWhere('s.suggestionType = :suggestionType', { suggestionType })
      .andWhere('s.status IN (:...statuses)', {
        statuses: [
          AiSuggestionStatus.PENDING_REVIEW,
          AiSuggestionStatus.ACCEPTED,
        ],
      })
      .orderBy('s.createdAt', 'DESC')
      .getOne();
  }

  async findByIdAndProposalAndOrg(
    id: string,
    proposalId: string,
    organizationId: string,
  ): Promise<ProposalAiSuggestion | null> {
    return this.repo.findOne({
      where: { id, proposalId, organizationId },
    });
  }

  async updateStatus(
    id: string,
    organizationId: string,
    status: AiSuggestionStatus,
  ): Promise<void> {
    await this.repo.update({ id, organizationId }, { status });
  }

  async markAccepted(
    data: {
      id: string;
      proposalId: string;
      organizationId: string;
      confirmedBy: string;
      createdProjectId: string;
    },
    manager?: EntityManager,
  ): Promise<boolean> {
    const repository = manager
      ? manager.getRepository(ProposalAiSuggestion)
      : this.repo;
    const result = await repository.update(
      {
        id: data.id,
        proposalId: data.proposalId,
        organizationId: data.organizationId,
      },
      {
        status: AiSuggestionStatus.ACCEPTED,
        confirmedBy: data.confirmedBy,
        confirmedAt: new Date(),
        createdProjectId: data.createdProjectId,
      },
    );
    return (result.affected ?? 0) > 0;
  }
}
