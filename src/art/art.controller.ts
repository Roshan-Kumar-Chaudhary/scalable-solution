import { Body, Controller, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { GetUser } from 'src/auth/decorator';
import { JwtGuard } from 'src/auth/guard/jwt.guard';
import { ArtUploadInterceptor } from 'src/common/art-upload.interceptors';
import { UserRole, User } from '@prisma/client';
import { ArtService } from './art.service';
import { UnAuthorizedArtsDTO } from './dto/unauthorized-art.dto';

@Controller('art')
export class ArtController {
    constructor(private readonly artService: ArtService) { }

    @Post('create')
    @UseInterceptors(ArtUploadInterceptor())
    @UseGuards(JwtGuard)
    async create(
        @UploadedFile() file: Express.MulterS3.File,
        @GetUser() user: User,

    ) {

        return this.artService.createArtWithMedia(user.id, file)
    }





    // @Post('anauthorized-create')
    // @UseInterceptors(ArtUploadInterceptor())
    // @UseGuards(JwtGuard)
    // async UnAuthorizedcreate(
    //     @UploadedFile() file: Express.MulterS3.File,
    //     @Body() dto:UnAuthorizedArtsDTO

    // ) {

    //     return this.artService.UnAuthorizedcreate(file,dto)
    // }


}
