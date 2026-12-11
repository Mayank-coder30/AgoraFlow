import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Role } from '../../../shared/enums';

export class CreateShareInviteDto {
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  maxUses?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  expiresInDays?: number;
}
