import { IsString } from "class-validator";

export class UnAuthorizedArtsDTO{
    @IsString()
    DeviceId:string

    @IsString()
    MacAddress:string

    @IsString()
    IpAddress:string
}