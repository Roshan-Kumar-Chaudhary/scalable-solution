import { IsNotEmpty, IsString } from 'class-validator';
import { CreateAnimationOptionsDto } from './create-animation-options.dto';

export class UnauthorizedAnimationDto extends CreateAnimationOptionsDto {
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
