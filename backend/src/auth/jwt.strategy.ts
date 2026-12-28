import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../users/users.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly usersService: UsersService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET ?? 'supersecretkey',
    });
  }

  async validate(payload: { sub: number; email: string }) {
    // A token can outlive its customer (deleted, or the database was re-seeded). Both
    // the email and the id must still match, or the login is no longer valid.
    const user = payload.sub && payload.email ? await this.usersService.findByEmail(payload.email) : null;
    if (!user || user.id !== payload.sub) throw new UnauthorizedException();
    return { userId: user.id, email: user.email };
  }
}
