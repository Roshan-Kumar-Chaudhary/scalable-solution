import { IsNotEmpty, IsString } from 'class-validator';
import { CreateArtOptionsDto } from './art-toption.dto';

export class UnAuthorizedArtsDTO extends CreateArtOptionsDto {
  @IsString()
  @IsNotEmpty()
  DeviceId!: string;

  @IsString()
  @IsNotEmpty()
  MacAddress!: string;

  @IsString()
  @IsNotEmpty()
  IpAddress!: string;
}