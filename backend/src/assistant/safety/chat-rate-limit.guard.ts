import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';

const WINDOW_MS = 60_000;

/** Sliding window per customer, in memory (per process). Runs after JwtAuthGuard. */
@Injectable()
export class ChatRateLimitGuard implements CanActivate {
  private readonly hits = new Map<number, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const { userId } = context.switchToHttp().getRequest().user;
    const limit = Number(process.env.CHAT_RATE_LIMIT) || 20;
    const now = Date.now();
    const recent = (this.hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= limit) {
      throw new HttpException(
        `Rate limit exceeded: max ${limit} messages per minute.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.hits.set(userId, [...recent, now]);
    return true;
  }
}
