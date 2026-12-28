import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export const MAX_TEXT_CHARS = 500_000;

export class IngestTextDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT_CHARS)
  text: string;
}

export class SearchDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  query: string;
}
