import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { CommentsRepository } from '../repositories/comments.repository';
import { ProposalsService } from '../../proposals/services/proposals.service';
import { ProposalAccessService } from '../../proposals/services/proposal-access.service';
import { CreateCommentDto, UpdateCommentDto } from '../dto';
import { PaginationDto } from '../../../shared/dto/pagination.dto';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  CommentSentiment,
  EventType,
  GovernanceEventType,
  ProposalStage,
  Role,
} from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class CommentsService {
  private readonly logger = new Logger(CommentsService.name);

  constructor(
    private readonly commentsRepository: CommentsRepository,
    @Inject(forwardRef(() => ProposalsService))
    private readonly proposalsService: ProposalsService,
    @Inject(forwardRef(() => ProposalAccessService))
    private readonly accessService: ProposalAccessService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
  ) {}

  async list(
    proposalId: string,
    organizationId: string,
    userId: string,
    role: string,
    query: PaginationDto,
  ) {
    await this.proposalsService.findAccessibleForUser(
      proposalId,
      organizationId,
      userId,
      role,
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const [data, total] = await this.commentsRepository.findByProposalAndOrg(
      proposalId,
      organizationId,
      page,
      limit,
    );

    return {
      data,
      meta: { page, total },
    };
  }

  async create(
    proposalId: string,
    organizationId: string,
    userId: string,
    role: string,
    dto: CreateCommentDto,
  ) {
    const { proposal, memberSubgroupIds } =
      await this.proposalsService.findAccessibleForUser(
        proposalId,
        organizationId,
        userId,
        role,
      );

    if (
      !this.accessService.canComment(
        userId,
        role,
        memberSubgroupIds,
        proposal,
      )
    ) {
      throw new AppError(
        ErrorCodes.DISCUSSION_CLOSED,
        'Comments are only open during discussion and voting stages',
        409,
      );
    }

    const content = dto.content.trim();
    const createdId = await this.dataSource.transaction(async (manager) => {
      const comment = await this.commentsRepository.create(
        {
          organizationId,
          proposalId,
          authorId: userId,
          content,
          sentiment: CommentSentiment.PENDING,
        },
        manager,
      );

      await this.proposalsService.recordGovernanceEvent(
        organizationId,
        proposalId,
        userId,
        GovernanceEventType.COMMENT_ADDED,
        { commentId: comment.id },
        manager,
      );

      return comment.id;
    });

    const hydrated = await this.commentsRepository.findByIdAndProposalAndOrg(
      createdId,
      proposalId,
      organizationId,
    );

    this.logger.log(
      `Comment created: ${createdId} on proposal ${proposalId} in org ${organizationId}`,
    );

    this.eventEmitter.emit(EventType.COMMENT_CREATED, {
      type: EventType.COMMENT_CREATED,
      payload: {
        entityId: createdId,
        proposalId,
        proposalTitle: proposal.title,
        creatorId: proposal.creatorId,
        subgroupId: proposal.subgroupId,
        comment: hydrated,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return hydrated;
  }

  async update(
    proposalId: string,
    commentId: string,
    organizationId: string,
    userId: string,
    role: string,
    dto: UpdateCommentDto,
  ) {
    const { proposal } = await this.proposalsService.findAccessibleForUser(
      proposalId,
      organizationId,
      userId,
      role,
    );

    const existing = await this.commentsRepository.findByIdAndProposalAndOrg(
      commentId,
      proposalId,
      organizationId,
    );
    if (!existing) {
      throw new AppError(
        ErrorCodes.COMMENT_NOT_FOUND,
        'Comment not found',
        404,
      );
    }

    if (existing.authorId !== userId && role !== Role.ADMIN) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'You can only edit your own comments',
        403,
      );
    }

    if (
      role !== Role.ADMIN &&
      proposal.stage !== ProposalStage.DISCUSSION &&
      proposal.stage !== ProposalStage.VOTING
    ) {
      throw new AppError(
        ErrorCodes.DISCUSSION_CLOSED,
        'Comments can no longer be edited once discussion is closed',
        409,
      );
    }

    const content = dto.content.trim();
    await this.dataSource.transaction(async (manager) => {
      await this.commentsRepository.update(
        commentId,
        organizationId,
        { content },
        manager,
      );
      await this.proposalsService.recordGovernanceEvent(
        organizationId,
        proposalId,
        userId,
        GovernanceEventType.COMMENT_UPDATED,
        { commentId },
        manager,
      );
    });

    const updated = await this.commentsRepository.findByIdAndProposalAndOrg(
      commentId,
      proposalId,
      organizationId,
    );

    this.eventEmitter.emit(EventType.COMMENT_UPDATED, {
      type: EventType.COMMENT_UPDATED,
      payload: {
        entityId: commentId,
        proposalId,
        subgroupId: proposal.subgroupId,
        comment: updated,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return updated;
  }

  async remove(
    proposalId: string,
    commentId: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<{ message: string }> {
    const { proposal } = await this.proposalsService.findAccessibleForUser(
      proposalId,
      organizationId,
      userId,
      role,
    );

    const existing = await this.commentsRepository.findByIdAndProposalAndOrg(
      commentId,
      proposalId,
      organizationId,
    );
    if (!existing) {
      throw new AppError(
        ErrorCodes.COMMENT_NOT_FOUND,
        'Comment not found',
        404,
      );
    }

    if (existing.authorId !== userId && role !== Role.ADMIN) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'You do not have permission to delete this comment',
        403,
      );
    }

    if (
      role !== Role.ADMIN &&
      proposal.stage !== ProposalStage.DISCUSSION &&
      proposal.stage !== ProposalStage.VOTING
    ) {
      throw new AppError(
        ErrorCodes.DISCUSSION_CLOSED,
        'Comments can no longer be deleted once discussion is closed',
        409,
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await this.commentsRepository.softDelete(
        commentId,
        organizationId,
        manager,
      );
      await this.proposalsService.recordGovernanceEvent(
        organizationId,
        proposalId,
        userId,
        GovernanceEventType.COMMENT_DELETED,
        { commentId },
        manager,
      );
    });

    this.eventEmitter.emit(EventType.COMMENT_DELETED, {
      type: EventType.COMMENT_DELETED,
      payload: {
        entityId: commentId,
        proposalId,
        subgroupId: proposal.subgroupId,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return { message: 'Comment deleted' };
  }

  async getCommentForAi(
    commentId: string,
    proposalId: string,
    organizationId: string,
  ) {
    return this.commentsRepository.findByIdAndProposalAndOrg(
      commentId,
      proposalId,
      organizationId,
    );
  }

  async listRecentContentsForAi(
    proposalId: string,
    organizationId: string,
    limit = 100,
  ) {
    return this.commentsRepository.findRecentTextsForAi(
      proposalId,
      organizationId,
      limit,
    );
  }

  async updateCommentSentiment(
    commentId: string,
    organizationId: string,
    sentiment: CommentSentiment,
  ): Promise<void> {
    await this.commentsRepository.update(commentId, organizationId, {
      sentiment,
    });
  }
}
