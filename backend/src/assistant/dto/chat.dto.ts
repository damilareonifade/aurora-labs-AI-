import { ArrayMaxSize, IsArray, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ChatDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message: string;

  @IsOptional()
  @IsUUID()
  threadId?: string;
}

export class SavingsGameDto {
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  answers: string[];

  @IsOptional()
  @IsUUID()
  threadId?: string;
}
