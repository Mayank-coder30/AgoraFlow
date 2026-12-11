import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  AttachmentsService,
  MAX_ATTACHMENT_SIZE_BYTES,
  UploadedFilePayload,
} from '../services/attachments.service';
import { AttachmentEntityQueryDto } from '../dto/list-attachments.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { RequestContext } from '../../../shared/interfaces';

@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @OrgScoped()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_ATTACHMENT_SIZE_BYTES + 1024 },
    }),
  )
  @Post('upload')
  async upload(
    @CurrentUser() user: RequestContext,
    @Query() query: AttachmentEntityQueryDto,
    @UploadedFile() file: UploadedFilePayload | undefined,
  ) {
    return this.attachmentsService.upload(
      user.organizationId!,
      user.userId,
      user.role!,
      query.entityType,
      query.entityId,
      file,
    );
  }

  @OrgScoped()
  @Get()
  async list(
    @CurrentUser() user: RequestContext,
    @Query() query: AttachmentEntityQueryDto,
  ) {
    return this.attachmentsService.list(
      user.organizationId!,
      user.userId,
      user.role!,
      query.entityType,
      query.entityId,
    );
  }

  @OrgScoped()
  @Get(':id/download')
  async download(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { attachment, buffer } = await this.attachmentsService.download(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
    );

    const safeFilename = attachment.originalName.replace(/"/g, '');
    res.set({
      'Content-Type': attachment.mimeType,
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'X-Content-Type-Options': 'nosniff',
    });

    return new StreamableFile(buffer);
  }

  @OrgScoped()
  @Delete(':id')
  async remove(
    @CurrentUser() user: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.attachmentsService.remove(
      id,
      user.organizationId!,
      user.userId,
      user.role!,
    );
    return { message: 'Attachment deleted' };
  }
}
