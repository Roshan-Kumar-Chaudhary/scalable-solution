import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class ErrorLogApiKeyGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const configuredApiKey = this.configService.get<string>('ERROR_LOG_API_KEY');

    if (!configuredApiKey) {
      throw new ServiceUnavailableException(
        'ERROR_LOG_API_KEY is not configured on the server',
      );
    }

    const providedApiKey =
      request.header('x-error-api-key') ?? this.extractBearerToken(request);

    if (!providedApiKey || providedApiKey !== configuredApiKey) {
      throw new UnauthorizedException('Invalid error log API key');
    }

    return true;
  }

  private extractBearerToken(request: Request): string | null {
    const authorizationHeader = request.header('authorization');

    if (!authorizationHeader?.startsWith('Bearer ')) {
      return null;
    }

    return authorizationHeader.slice(7).trim();
  }
}
