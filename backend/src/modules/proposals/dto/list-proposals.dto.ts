import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '../../../shared/dto/pagination.dto';
import { ProposalPriority, ProposalStage } from '../../../shared/enums';

export class ListProposalsDto extends PaginationDto {
  @IsOptional()
  @IsEnum(ProposalStage)
  stage?: ProposalStage;

  @IsOptional()
  @IsUUID()
  subgroupId?: string;

  @IsOptional()
  @IsEnum(ProposalPriority)
  priorityLevel?: ProposalPriority;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  mine?: boolean;
}
