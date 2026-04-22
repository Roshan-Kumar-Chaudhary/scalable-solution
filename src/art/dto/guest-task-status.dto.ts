import { IsNotEmpty, IsString } from 'class-validator';

export class GuestTaskStatusDto {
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
