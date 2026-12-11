import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { AiOrchestratorService } from '../services/ai-orchestrator.service';
import { DomainEvent } from '../../../shared/interfaces';
import { EventType, ProposalStage } from '../../../shared/enums';

@Injectable()
export class AiListener {
  private readonly logger = new Logger(AiListener.name);

  constructor(private readonly aiOrchestrator: AiOrchestratorService) {}

  @OnEvent(EventType.PROPOSAL_CREATED)
  async onProposalCreated(event: DomainEvent): Promise<void> {
    if (
      !event.organizationId ||
      !event.payload?.entityId ||
      event.payload?.stage === ProposalStage.DRAFT
    ) {
      return;
    }
    try {
      await this.aiOrchestrator.enqueueAutoProposalSummary(
        event.organizationId,
        event.payload.entityId,
        event.triggeredBy,
      );
    } catch (err: any) {
      this.logger.error(`Failed to enqueue proposal AI summary: ${err?.message}`);
    }
  }

  @OnEvent(EventType.PROPOSAL_STAGE_CHANGED)
  async onProposalStageChanged(event: DomainEvent): Promise<void> {
    const proposalId = event.payload?.entityId;
    if (!event.organizationId || !proposalId) return;

    const { from, to } = event.payload ?? {};
    try {
      if (from === ProposalStage.DRAFT && to === ProposalStage.SUBMITTED) {
        await this.aiOrchestrator.enqueueAutoProposalSummary(
          event.organizationId,
          proposalId,
          event.triggeredBy,
        );
      } else if (to === ProposalStage.REVIEW) {
        await this.aiOrchestrator.enqueueAutoReadinessBrief(
          event.organizationId,
          proposalId,
          event.triggeredBy,
        );
      } else if (to === ProposalStage.APPROVED) {
        await this.aiOrchestrator.enqueueAutoProjectSuggestion(
          event.organizationId,
          proposalId,
          event.triggeredBy,
        );
      }
    } catch (err: any) {
      this.logger.error(
        `Failed to enqueue stage-triggered AI job (${to}): ${err?.message}`,
      );
    }
  }

  @OnEvent(EventType.COMMENT_CREATED)
  async onCommentCreated(event: DomainEvent): Promise<void> {
    const commentId = event.payload?.entityId;
    const proposalId = event.payload?.proposalId;
    if (!event.organizationId || !commentId || !proposalId) return;

    try {
      await this.aiOrchestrator.enqueueAutoCommentSentiment(
        event.organizationId,
        proposalId,
        commentId,
        event.triggeredBy,
      );
    } catch (err: any) {
      this.logger.error(
        `Failed to enqueue comment sentiment job: ${err?.message}`,
      );
    }
  }
}
