import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ProposalPriority } from '../../../shared/enums';

export class UpdateProposalDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @ValidateIf((o) => o.problemStatement !== null)
  @IsString()
  @MaxLength(5000)
  problemStatement?: string | null;

  @IsOptional()
  @ValidateIf((o) => o.expectedBenefits !== null)
  @IsString()
  @MaxLength(5000)
  expectedBenefits?: string | null;

  @IsOptional()
  @IsEnum(ProposalPriority)
  priorityLevel?: ProposalPriority;

  @IsOptional()
  @ValidateIf((o) => o.estimatedCost !== null)
  @IsString()
  @MaxLength(120)
  estimatedCost?: string | null;

  @IsOptional()
  @ValidateIf((o) => o.estimatedImpact !== null)
  @IsString()
  @MaxLength(255)
  estimatedImpact?: string | null;

  @IsOptional()
  @ValidateIf((o) => o.subgroupId !== null)
  @IsUUID()
  subgroupId?: string | null;
}
