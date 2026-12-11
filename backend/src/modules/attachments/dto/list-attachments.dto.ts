import { IsIn, IsUUID } from 'class-validator';

export class AttachmentEntityQueryDto {
  @IsIn(['proposal', 'task'])
  entityType: 'proposal' | 'task';

  @IsUUID()
  entityId: string;
}
