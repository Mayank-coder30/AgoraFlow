import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateOrgSettingsDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsBoolean()
  restrictVotingToSubgroup?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  defaultQuorumPercentage?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  defaultApprovalThreshold?: number;
}
