import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ProposalStage } from '../../../shared/enums';

export class TransitionProposalDto {
  @IsEnum(ProposalStage)
  stage: ProposalStage;

  @IsOptional()
  @IsISO8601()
  votingEndsAt?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  quorumPercentage?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  approvalThreshold?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  decisionNotes?: string;
}
