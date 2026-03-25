import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateJobShareDto {
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(280)
  caption?: string;
}
