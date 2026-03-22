import { IsNotEmpty, IsString } from 'class-validator';

export class UnAuthorizedArtsDTO {
  @IsString()
  @IsNotEmpty()
  DeviceId: string;

  @IsString()
  @IsNotEmpty()
  MacAddress: string;

  @IsString()
  @IsNotEmpty()
  IpAddress: string;
}
