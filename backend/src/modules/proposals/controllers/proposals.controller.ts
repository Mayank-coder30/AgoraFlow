import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ProposalsService } from '../services/proposals.service';
import {
  ConvertProposalDto,
  CreateProposalDto,
  ListProposalsDto,
  TransitionProposalDto,
  UpdateProposalDto,
} from '../dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { RequireLimit } from '../../billing/decorators/require-limit.decorator';
import { LimitGuard } from '../../billing/guards/limit.guard';
import { PaginationDto } from '../../../shared/dto/pagination.dto';
import { Permission, Role } from '../../../shared/enums';
import { RequestContext } from '../../../shared/interfaces';

@Controller('proposals')
export class ProposalsController {
  constructor(private readonly proposalsService: ProposalsService) {}

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_CREATE)
  @Post()
  async create(
    @CurrentUser() user: RequestContext,
    @Body() dto: CreateProposalDto,
  ) {
    return this.proposalsService.create(
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_READ)
  @Get()
  async findAll(
    @CurrentUser() user: RequestContext,
    @Query() query: ListProposalsDto,
  ) {
    return this.proposalsService.findAll(
      user.organizationId!,
      user.userId,
      user.role!,
      query,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_READ)
  @Get(':id')
  async findOne(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.proposalsService.findOne(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_UPDATE)
  @Patch(':id')
  async update(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProposalDto,
  ) {
    return this.proposalsService.update(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  // Creators can submit their own draft (`draft -> submitted`), while all other
  // governance transitions require Role.ADMIN (enforced inside ProposalsService.transition).
  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_READ)
  @Post(':id/transition')
  async transition(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionProposalDto,
  ) {
    return this.proposalsService.transition(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.PROJECT_CREATE)
  @UseGuards(LimitGuard)
  @RequireLimit('projects')
  @Post(':id/convert-to-project')
  async convertToProject(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConvertProposalDto,
  ) {
    return this.proposalsService.convertToProject(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_DELETE)
  @Delete(':id')
  async remove(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.proposalsService.remove(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_READ)
  @Get(':id/timeline')
  async getTimeline(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationDto,
  ) {
    return this.proposalsService.getTimeline(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
      query,
    );
  }
}
