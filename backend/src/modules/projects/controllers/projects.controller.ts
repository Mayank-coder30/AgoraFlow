import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ProjectsService } from '../services/projects.service';
import { MilestonesService } from '../services/milestones.service';
import {
  CreateProjectDto,
  UpdateProjectDto,
  ListProjectsDto,
  CreateMilestoneDto,
  UpdateMilestoneDto,
} from '../dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { RequireLimit } from '../../billing/decorators/require-limit.decorator';
import { LimitGuard } from '../../billing/guards/limit.guard';
import { RequestContext } from '../../../shared/interfaces';
import { Permission, Role } from '../../../shared/enums';

@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly milestonesService: MilestonesService,
  ) {}

  @OrgScoped()
  @RequirePermissions(Permission.PROJECT_CREATE)
  @UseGuards(LimitGuard)
  @RequireLimit('projects')
  @Post()
  async create(
    @CurrentUser() user: RequestContext,
    @Body() dto: CreateProjectDto,
  ) {
    return this.projectsService.create(user.organizationId!, user.userId, dto);
  }

  @OrgScoped()
  @Get()
  async findAll(
    @CurrentUser() user: RequestContext,
    @Query() query: ListProjectsDto,
  ) {
    return this.projectsService.findAll(user.organizationId!, query);
  }

  @OrgScoped()
  @Get(':id')
  async findOne(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.projectsService.findOne(id, user.organizationId!);
  }

  @OrgScoped()
  @Get(':id/progress')
  async getProgress(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.projectsService.getProgress(id, user.organizationId!);
  }

  @OrgScoped()
  @Get(':id/milestones')
  async listMilestones(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.milestonesService.findAllByProject(id, user.organizationId!);
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROJECT_UPDATE)
  @Post(':id/milestones')
  async createMilestone(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateMilestoneDto,
  ) {
    return this.milestonesService.create(
      id,
      user.organizationId!,
      user.userId,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROJECT_UPDATE)
  @Patch(':id/milestones/:milestoneId')
  async updateMilestone(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: UpdateMilestoneDto,
  ) {
    return this.milestonesService.update(
      milestoneId,
      id,
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROJECT_UPDATE)
  @Delete(':id/milestones/:milestoneId')
  async removeMilestone(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
  ) {
    return this.milestonesService.remove(
      milestoneId,
      id,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.PROJECT_UPDATE)
  @Patch(':id')
  async update(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projectsService.update(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.PROJECT_DELETE)
  @Delete(':id')
  async remove(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.projectsService.remove(id, user.organizationId!, user.userId);
  }
}
