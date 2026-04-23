import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { AuthDto } from './dto';
import { SuperAdminAuthService } from './auth.service';
import { GetUser } from './decorator';
import { JwtGuard } from './guard';
import { UserRole } from '@prisma/client';

@Controller('superAdminAuth')
export class AuthController {
  constructor(private readonly superAdminAuth: SuperAdminAuthService) {}

  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtGuard)
  @Post('signup')
  signup(
    @GetUser() user: { role: UserRole },
    @Body() dto: AuthDto,
  ) {
    return this.superAdminAuth.signup(dto, user.role);
  }

  @HttpCode(HttpStatus.OK)
  @Post('signin')
  signin(@Body() dto: AuthDto) {
    return this.superAdminAuth.signin(dto);
  }

  @UseGuards(JwtGuard)
  @Get('me')
  getMe(@GetUser() user: { id: string; sessionId: string }) {
    return this.superAdminAuth.getMe(user.id, user.sessionId);
  }
}
