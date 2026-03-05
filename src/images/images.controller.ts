// import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
// import { CreateImageDto } from './dto/create-image.dto';
// import { ImagesService } from './images.service';
// // import { JwtAuthGuard } from '../auth/jwt-auth.guard';

// @Controller('images')
// export class ImagesController {
//   constructor(private readonly imagesService: ImagesService) {}

// //   @UseGuards(JwtAuthGuard)
//   @Post()
//   async create(@Req() req, @Body() createImageDto: CreateImageDto) {
//     const userId = req.user.id;
//     const image = await this.imagesService.createImage(userId, createImageDto.prompt);
//     return image;
//   }

// //   @UseGuards(JwtAuthGuard)
//   @Get()
//   async findAll(@Req() req) {
//     return this.imagesService.findAllByUser(req.user.id);
//   }
// }
