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
} from '@nestjs/common';
import { CommentsService } from '../services/comments.service';
import { CreateCommentDto, UpdateCommentDto } from '../dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { PaginationDto } from '../../../shared/dto/pagination.dto';
import { Permission } from '../../../shared/enums';
import { RequestContext } from '../../../shared/interfaces';

@Controller('proposals/:proposalId/comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @OrgScoped()
  @RequirePermissions(Permission.PROPOSAL_READ)
  @Get()
  async list(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Query() query: PaginationDto,
  ) {
    return this.commentsService.list(
      proposalId,
      user.organizationId!,
      user.userId,
      user.role!,
      query,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.COMMENT_CREATE)
  @Post()
  async create(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.commentsService.create(
      proposalId,
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.COMMENT_CREATE)
  @Patch(':commentId')
  async update(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() dto: UpdateCommentDto,
  ) {
    return this.commentsService.update(
      proposalId,
      commentId,
      user.organizationId!,
      user.userId,
      user.role!,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.COMMENT_CREATE)
  @Delete(':commentId')
  async remove(
    @CurrentUser() user: RequestContext,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.commentsService.remove(
      proposalId,
      commentId,
      user.organizationId!,
      user.userId,
      user.role!,
    );
  }
}
