import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  IsIn,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateArtOptionsDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  prompt?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }

    const parsedValue = Number(value);
    return Number.isNaN(parsedValue) ? value : parsedValue;
  })
  @IsInt()
  @Min(3000)
  @Max(6000)
  durationMs?: number;

  @IsOptional()
  @Transform(({ value }) => (value === '760p' ? '720p' : value))
  @IsIn(['480p', '720p', '1080p'])
  resolution?: '480p' | '720p' | '1080p';

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  audioEnabled?: boolean;
}
