import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';

export class AssignMemberSubgroupsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  subgroupIds: string[];
}
