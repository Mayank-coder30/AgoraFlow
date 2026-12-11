import { IsEnum } from 'class-validator';
import { VoteType } from '../../../shared/enums';

export class CastVoteDto {
  @IsEnum(VoteType)
  voteType: VoteType;
}
