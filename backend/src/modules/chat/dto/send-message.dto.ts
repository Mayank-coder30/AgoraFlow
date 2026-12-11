import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SendChatMessageDto {
  @IsString()
  @IsNotEmpty({ message: 'Message content cannot be empty' })
  @MaxLength(4000, { message: 'Message cannot exceed 4000 characters' })
  content: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  clientMessageId?: string;
}
