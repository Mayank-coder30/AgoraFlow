import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ProposalPriority, ProposalStage } from '../../../shared/enums';

export class CreateProposalDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  description: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  problemStatement?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  expectedBenefits?: string;

  @IsOptional()
  @IsEnum(ProposalPriority)
  priorityLevel?: ProposalPriority;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  estimatedCost?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  estimatedImpact?: string;

  @IsOptional()
  @IsUUID()
  subgroupId?: string;

  @IsOptional()
  @IsIn([ProposalStage.DRAFT, ProposalStage.SUBMITTED])
  stage?: ProposalStage.DRAFT | ProposalStage.SUBMITTED;
}
