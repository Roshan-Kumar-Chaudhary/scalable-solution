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

function parseDurationToMs(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'number') {
    return value <= 12 ? value * 1000 : value;
  }

  if (typeof value !== 'string') {
    return value;
  }

  const normalizedValue = value.trim().toLowerCase();

  const secondsMatch = normalizedValue.match(/^(\d+)\s*(s|sec|secs|second|seconds)$/);
  if (secondsMatch) {
    return Number(secondsMatch[1]) * 1000;
  }

  const numericValue = Number(normalizedValue);
  if (!Number.isNaN(numericValue)) {
    return numericValue <= 12 ? numericValue * 1000 : numericValue;
  }

  return value;
}

function parseResolution(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    return value;
  }

  const normalizedValue = value.trim().toLowerCase();

  if (
    normalizedValue === '480' ||
    normalizedValue === '480p' ||
    normalizedValue === '480 pixel' ||
    normalizedValue === '480 pixels' ||
    normalizedValue === '480px'
  ) {
    return '480p';
  }

  if (
    normalizedValue === '720' ||
    normalizedValue === '720p' ||
    normalizedValue === '720 pixel' ||
    normalizedValue === '720 pixels' ||
    normalizedValue === '720px' ||
    normalizedValue === '760p'
  ) {
    return '720p';
  }

  if (
    normalizedValue === '1080' ||
    normalizedValue === '1080p' ||
    normalizedValue === '1080 pixel' ||
    normalizedValue === '1080 pixels' ||
    normalizedValue === '1080px'
  ) {
    return '1080p';
  }

  return value;
}

export class CreateArtOptionsDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  prompt?: string;

  @IsOptional()
  @Transform(({ value }) => parseDurationToMs(value))
  @IsInt()
  @Min(3000)
  @Max(6000)
  durationMs?: number;

  @IsOptional()
  @Transform(({ value }) => parseResolution(value))
  @IsIn(['480p', '720p', '1080p'])
  resolution?: '480p' | '720p' | '1080p';

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  audioEnabled?: boolean;
}
