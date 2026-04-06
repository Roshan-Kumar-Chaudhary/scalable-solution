import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class ListPublishedJobsDto {
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined) {
      return 1;
    }

    const parsedValue = Number(value);
    return Number.isNaN(parsedValue) ? value : parsedValue;
  })
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined) {
      return 50;
    }

    const parsedValue = Number(value);
    return Number.isNaN(parsedValue) ? value : parsedValue;
  })
  @IsInt()
  @Min(1)
  @Max(50)
  take = 50;
}
