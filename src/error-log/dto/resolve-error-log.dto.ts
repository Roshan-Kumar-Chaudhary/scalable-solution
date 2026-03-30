import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class ResolveErrorLogDto {
  @IsOptional()
  @IsBoolean()
  resolved?: boolean;

  @IsOptional()
  @IsString()
  note?: string;
}
