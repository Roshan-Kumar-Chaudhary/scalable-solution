import { Allow, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateErrorLogDto {
  @IsString()
  @IsNotEmpty()
  source: string;

  @IsOptional()
  @IsString()
  environment?: string;

  @IsOptional()
  @IsString()
  service?: string;

  @IsOptional()
  @IsString()
  method?: string;

  @IsOptional()
  @IsString()
  path?: string;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(599)
  statusCode?: number;

  @IsString()
  @IsNotEmpty()
  message: string;

  @IsOptional()
  @IsString()
  stack?: string;

  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @IsString()
  serverName?: string;

  @IsOptional()
  @IsString()
  ipAddress?: string;

  @IsOptional()
  @IsString()
  userAgent?: string;

  @IsOptional()
  @Allow()
  requestHeaders?: unknown;

  @IsOptional()
  @Allow()
  requestBody?: unknown;

  @IsOptional()
  @Allow()
  queryParams?: unknown;

  @IsOptional()
  @Allow()
  routeParams?: unknown;

  @IsOptional()
  @Allow()
  meta?: unknown;
}
