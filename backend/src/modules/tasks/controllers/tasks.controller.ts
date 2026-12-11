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
} from '@nestjs/common';
import { TasksService } from '../services/tasks.service';
import {
  AddTaskDependencyDto,
  CreateTaskDto,
  UpdateTaskDto,
  TaskFilterDto,
} from '../dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { RequestContext } from '../../../shared/interfaces';
import { Permission } from '../../../shared/enums';

@Controller()
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @OrgScoped()
  @RequirePermissions(Permission.TASK_CREATE)
  @Post('projects/:projectId/tasks')
  async create(
    @CurrentUser() user: RequestContext,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateTaskDto,
  ) {
    return this.tasksService.create(
      projectId,
      user.organizationId!,
      user.userId,
      dto,
    );
  }

  @OrgScoped()
  @Get('projects/:projectId/tasks')
  async findByProject(
    @CurrentUser() user: RequestContext,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() filters: TaskFilterDto,
  ) {
    return this.tasksService.findByProject(
      projectId,
      user.organizationId!,
      filters,
    );
  }

  @OrgScoped()
  @Get('tasks')
  async findAll(
    @CurrentUser() user: RequestContext,
    @Query() filters: TaskFilterDto,
  ) {
    return this.tasksService.findAll(user.organizationId!, filters);
  }

  @OrgScoped()
  @Get('tasks/:id')
  async findOne(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tasksService.findOne(id, user.organizationId!);
  }

  @OrgScoped()
  @RequirePermissions(Permission.TASK_UPDATE)
  @Patch('tasks/:id')
  async update(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasksService.update(
      id,
      user.organizationId!,
      user.userId,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.TASK_DELETE)
  @Delete('tasks/:id')
  async remove(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tasksService.remove(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }

  @OrgScoped()
  @Get('tasks/:id/dependencies')
  async getDependencies(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tasksService.getDependencies(id, user.organizationId!);
  }

  @OrgScoped()
  @RequirePermissions(Permission.TASK_UPDATE)
  @Post('tasks/:id/dependencies')
  async addDependency(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddTaskDependencyDto,
  ) {
    return this.tasksService.addDependency(
      id,
      dto.dependsOnTaskId,
      user.organizationId!,
      user.userId,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.TASK_UPDATE)
  @Delete('tasks/:id/dependencies/:dependsOnTaskId')
  async removeDependency(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dependsOnTaskId', ParseUUIDPipe) dependsOnTaskId: string,
  ) {
    return this.tasksService.removeDependency(
      id,
      dependsOnTaskId,
      user.organizationId!,
      user.userId,
    );
  }
}
