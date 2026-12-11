import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { VotingService } from '../services/voting.service';
import { CastVoteDto } from '../dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { Permission } from '../../../shared/enums';
import { RequestContext } from '../../../shared/interfaces';

@Controller('proposals/:proposalId')
export class VotingController {
  constructor(private readonly votingService: VotingService) {}

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_READ)
  @Get('vote')
  async getUserVote(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
  ) {
    return this.votingService.getUserVote(
      proposalId,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_VOTE)
  @Post('vote')
  async castVote(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Body() dto: CastVoteDto,
  ) {
    return this.votingService.castVote(
      proposalId,
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_READ)
  @Get('results')
  async getResults(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
  ) {
    return this.votingService.getResults(
      proposalId,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }
}
