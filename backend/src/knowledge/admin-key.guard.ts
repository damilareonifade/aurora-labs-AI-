import {
  CanActivate, ExecutionContext, Injectable, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';

/**
 * Whoever can add documents decides what the assistant tells customers, so a customer's
 * login is not enough. The app has no staff roles yet; this is a shared key.
 */
@Injectable()
export class AdminKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const key = process.env.KNOWLEDGE_ADMIN_KEY;
    if (!key) throw new ServiceUnavailableException('Set KNOWLEDGE_ADMIN_KEY to use the staff routes.');
    const given = context.switchToHttp().getRequest().headers['x-admin-key'];
    const digest = (value: string) => createHash('sha256').update(value).digest();
    if (typeof given !== 'string' || !timingSafeEqual(digest(given), digest(key))) {
      throw new UnauthorizedException('Invalid admin key.');
    }
    return true;
  }
}
