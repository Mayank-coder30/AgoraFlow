import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AiOrchestratorService } from '../services/ai-orchestrator.service';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { RequirePlan } from '../../billing/decorators/require-plan.decorator';
import { PlanGuard } from '../../billing/guards/plan.guard';
import { Permission, Role } from '../../../shared/enums';
import { RequestContext } from '../../../shared/interfaces';

@Controller('proposals/:proposalId/ai')
export class AiController {
  constructor(private readonly aiOrchestrator: AiOrchestratorService) {}

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_READ)
  @Get('suggestions')
  async getSuggestions(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
  ) {
    return this.aiOrchestrator.getSuggestionsForProposal(
      proposalId,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }

  @OrgScoped()
  @UseGuards(PlanGuard)
  @RequirePlan('ai_analysis')
  @RequirePermissions(Permission.AI_TRIGGER)
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('analyze')
  async analyzeProposal(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
  ) {
    return this.aiOrchestrator.enqueueProposalAnalysis(
      user.organizationId!,
      proposalId,
      user.userId,
      user.role!,
      true,
    );
  }

  @OrgScoped()
  @UseGuards(PlanGuard)
  @RequirePlan('ai_analysis')
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.AI_TRIGGER)
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('readiness-brief')
  async generateReadinessBrief(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
  ) {
    return this.aiOrchestrator.enqueueReadinessBrief(
      user.organizationId!,
      proposalId,
      user.userId,
      user.role!,
      true,
    );
  }

  @OrgScoped()
  @UseGuards(PlanGuard)
  @RequirePlan('ai_analysis')
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.AI_TRIGGER)
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('suggest-project')
  async suggestProject(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
  ) {
    return this.aiOrchestrator.enqueueProjectSuggestion(
      user.organizationId!,
      proposalId,
      user.userId,
      user.role!,
      true,
    );
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.PROPOSAL_MANAGE_STAGE)
  @Post('suggestions/:suggestionId/dismiss')
  async dismissSuggestion(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Param('suggestionId', ParseUUIDPipe) suggestionId: string,
  ) {
    return this.aiOrchestrator.dismissSuggestion(
      suggestionId,
      proposalId,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }
}
