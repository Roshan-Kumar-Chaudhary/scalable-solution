import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { UpdateProfileDto } from 'src/auth/dto/update-profile.dto';
import { UserService } from './user.service';

@Controller('users')
export class UserController {
    constructor(private readonly userService: UserService) {}

    @UseGuards(AuthGuard('jwt'))
    @Get('me')
    getMe(@Req() req: Request) {
        return req.user;
    }

    @UseGuards(AuthGuard('jwt'))
    @Patch('me')
    updateMe(@Req() req: Request, @Body() dto: UpdateProfileDto) {
        const user = req.user as { id: string };
        return this.userService.updateMe(user.id, dto);
    }
}
