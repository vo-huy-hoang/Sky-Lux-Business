import {
  Injectable,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import {
  ThrottlerLimitDetail,
  ThrottlerRequest,
} from '@nestjs/throttler/dist/throttler.guard.interface';
import { THROTTLER_LIMIT } from '@nestjs/throttler/dist/throttler.constants';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  parseCookieHeader,
} from '../utils/cookie.util';
import { derivePurposeSecret } from '../utils/jwt-purpose.util';

const LOGIN_PATHS = new Set(['/api/auth/login', '/auth/login']);
const REFRESH_PATHS = new Set(['/api/auth/refresh', '/auth/refresh']);
const IP_CEILING_MULTIPLIER = 4;
const MIN_IP_CEILING = 20;

@Injectable()
export class CustomThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions()
    options: ThrottlerModuleOptions,
    @InjectThrottlerStorage()
    storageService: ThrottlerStorage,
    reflector: Reflector,
    @Optional()
    private readonly jwtService?: JwtService,
    @Optional()
    private readonly configService?: ConfigService,
  ) {
    super(options, storageService, reflector);
  }

  /**
   * Phân tách phạm vi Throttler:
   * - Throttler 'auth' (limit: 5) chỉ được phép chạy trên các route có gắn @Throttle({ auth: ... })
   * - Các route nghiệp vụ thông thường (Dashboard, Dossiers, Tasks,...) tự động bỏ qua 'auth' và dùng 'default' (120 req/phút)
   */
  protected async handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    const { context, throttler } = requestProps;

    if (throttler.name === 'auth') {
      const handler = context.getHandler();
      const classRef = context.getClass();
      const authLimit = this.reflector.getAllAndOverride<number | undefined>(
        THROTTLER_LIMIT + throttler.name,
        [handler, classRef],
      );

      // Bỏ qua bộ đếm 'auth' nếu endpoint không yêu cầu bảo vệ auth đặc thù
      if (!authLimit) {
        return true;
      }

      // Kiểm tra trần giới hạn cấp IP khi có email đăng nhập (chống tấn công vét cạn / password spraying từ 1 IP)
      const req = context.switchToHttp().getRequest();
      if (req && this.storageService) {
        const email = this.normalizeBodyEmail(req);
        if (email) {
          const ip = this.resolveClientIp(req);
          const ipLimit = Math.max(
            authLimit * IP_CEILING_MULTIPLIER,
            MIN_IP_CEILING,
          );
          const ipKey = `ip-ceiling:${ip}`;
          const ipRecord = await this.storageService.increment(
            ipKey,
            requestProps.ttl,
            ipLimit,
            requestProps.blockDuration,
            throttler.name,
          );
          if (ipRecord.isBlocked) {
            await this.throwThrottlingException(context, {
              limit: ipLimit,
              ttl: requestProps.ttl,
              key: ipKey,
              tracker: ip,
              totalHits: ipRecord.totalHits,
              timeToExpire: ipRecord.timeToExpire,
              isBlocked: true,
              timeToBlockExpire: ipRecord.timeToBlockExpire,
            });
          }
        }
      }
    }

    return super.handleRequest(requestProps);
  }

  protected async getTracker(req: Record<string, any>): Promise<string> {
    const ip = this.resolveClientIp(req);
    const email = this.normalizeBodyEmail(req);
    const requestPath = this.resolveRequestPath(req);
    const isLoginPath = LOGIN_PATHS.has(requestPath);

    // Luôn giữ khóa theo IP + Email trên endpoint đăng nhập để cookie cũ không bỏ qua cơ chế chống brute-force
    if (isLoginPath) {
      return email ? `${ip}:${email}` : ip;
    }

    // Người dùng đã xác thực dùng hạn mức riêng theo userId (tránh cả văn phòng chung 1 IP Wi-Fi bị 429 hàng loạt)
    const authenticatedUserId = await this.resolveAuthenticatedUserId(
      req,
      requestPath,
    );
    if (authenticatedUserId) {
      return `user:${authenticatedUserId}`;
    }

    // Chỉ tách bucket theo email khi không có đường dẫn (unit call trực tiếp); mọi route public khác khóa cứng theo IP
    if (!requestPath && email) {
      return `${ip}:${email}`;
    }

    return ip;
  }

  protected getErrorMessage(
    _context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<string> {
    const seconds = this.toLockoutSeconds(throttlerLimitDetail.timeToExpire);
    return Promise.resolve(
      `Bạn đã thao tác quá nhiều lần. Vui lòng thử lại sau ${seconds} giây.`,
    );
  }

  protected async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const seconds = this.toLockoutSeconds(throttlerLimitDetail.timeToExpire);
    const message = await this.getErrorMessage(context, throttlerLimitDetail);

    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message,
        lockoutSeconds: seconds,
        error: 'Too Many Requests',
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private toLockoutSeconds(timeToExpireMs: number): number {
    return Math.max(1, Math.ceil(timeToExpireMs / 1000));
  }

  private resolveClientIp(req: Record<string, any>): string {
    return (
      req?.ip ||
      req?.socket?.remoteAddress ||
      req?.connection?.remoteAddress ||
      'unknown-ip'
    );
  }

  private normalizeBodyEmail(req: Record<string, any>): string {
    return req?.body?.email
      ? String(req.body.email).toLowerCase().trim()
      : '';
  }

  private resolveRequestPath(req: Record<string, any>): string {
    const raw = String(req?.originalUrl || req?.url || '').split('?')[0];
    return raw.replace(/\/+$/, '').toLowerCase();
  }

  private extractBearerToken(authHeader: unknown): string | undefined {
    if (typeof authHeader !== 'string') return undefined;
    const match = /^bearer\s+(.+)$/i.exec(authHeader.trim());
    return match?.[1]?.trim() || undefined;
  }

  private async verifyUserIdFromToken(
    token: string,
    purpose: 'access' | 'refresh',
    secret: string,
  ): Promise<string | null> {
    try {
      const payload = await this.jwtService!.verifyAsync<{ id?: unknown }>(
        token,
        { secret: derivePurposeSecret(secret, purpose) },
      );
      return typeof payload?.id === 'string' && payload.id.trim()
        ? payload.id.trim()
        : null;
    } catch {
      return null;
    }
  }

  private async resolveAuthenticatedUserId(
    req: Record<string, any>,
    requestPath: string,
  ): Promise<string | null> {
    if (typeof req?.user?.id === 'string' && req.user.id.trim()) {
      return req.user.id.trim();
    }

    if (!this.jwtService || !this.configService) {
      return null;
    }

    const secret = this.configService.get<string>('JWT_SECRET');
    if (!secret) {
      return null;
    }

    const cookies = parseCookieHeader(req?.headers?.cookie);
    const cookieAccessToken = cookies[ACCESS_TOKEN_COOKIE];
    const bearerToken = this.extractBearerToken(req?.headers?.authorization);

    const accessCandidates = [cookieAccessToken, bearerToken].filter(
      (token): token is string => Boolean(token),
    );
    for (const candidate of accessCandidates) {
      const userId = await this.verifyUserIdFromToken(
        candidate,
        'access',
        secret,
      );
      if (userId) {
        return userId;
      }
    }

    const refreshToken = cookies[REFRESH_TOKEN_COOKIE];
    if (REFRESH_PATHS.has(requestPath) && refreshToken) {
      return this.verifyUserIdFromToken(refreshToken, 'refresh', secret);
    }

    return null;
  }
}
