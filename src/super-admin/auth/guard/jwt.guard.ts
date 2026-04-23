import { AuthGuard } from "@nestjs/passport";

export class JwtGuard extends AuthGuard('super-admin-jwt'){
    constructor(){
        super();
    }
}
