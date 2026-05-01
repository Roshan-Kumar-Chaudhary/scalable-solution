import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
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

function parseNumeric(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'number') {
    return value;
  }

  if (typeof value !== 'string') {
    return value;
  }

  const numericValue = Number(value.trim());
  return Number.isNaN(numericValue) ? value : numericValue;
}

function parseResolution(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    return value;
  }

  const normalizedValue = value.trim().toLowerCase();

  if (['480', '480p', '480 pixel', '480 pixels', '480px'].includes(normalizedValue)) {
    return '480p';
  }

  if (
    ['720', '720p', '720 pixel', '720 pixels', '720px', '760p'].includes(
      normalizedValue,
    )
  ) {
    return '720p';
  }

  if (['1080', '1080p', '1080 pixel', '1080 pixels', '1080px'].includes(normalizedValue)) {
    return '1080p';
  }

  return value;
}

function parseAspectRatio(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    return value;
  }

  return value.trim().replace(/\s+/g, '');
}

export class CreateAnimationOptionsDto {
  @IsOptional()
  @IsString()
  @MaxLength(7000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  prompt?: string;

  @IsOptional()
  @Transform(({ value }) => parseDurationToMs(value))
  @IsInt()
  @Min(2000)
  @Max(12000)
  durationMs?: number;

  @IsOptional()
  @Transform(({ value }) => parseNumeric(value))
  @IsNumber()
  @Min(2)
  @Max(12)
  durationSeconds?: number;

  @IsOptional()
  @Transform(({ value }) => parseNumeric(value))
  @IsInt()
  @Min(48)
  @Max(288)
  frameCount?: number;

  @IsOptional()
  @Transform(({ value }) => parseResolution(value))
  @IsIn(['480p', '720p', '1080p'])
  resolution?: '480p' | '720p' | '1080p';

  @IsOptional()
  @Transform(({ value }) => parseAspectRatio(value))
  @IsIn(['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'])
  aspectRatio?: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16';

  @IsOptional()
  @Transform(({ value }) => parseNumeric(value))
  @IsInt()
  @Min(1)
  @Max(5)
  quantity?: number;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  audioEnabled?: boolean;
}
