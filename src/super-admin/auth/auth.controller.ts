import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { AuthDto } from './dto';
import { SuperAdminAuthService } from './auth.service';

@Controller('superAdminAuth')
export class AuthController {

    constructor(private readonly superAdminAuth: SuperAdminAuthService) { }

    @HttpCode(HttpStatus.OK)
    @Post('signup')
    signup(@Body() dto: AuthDto) {
        return this.superAdminAuth.signup(dto);
    }
    @HttpCode(HttpStatus.OK)
    @Post('signin')
    signin(@Body() dto: AuthDto) {
        return this.superAdminAuth.signin(dto);
    }

}
