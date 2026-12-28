import { HttpStatus, HttpException, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerStorageRedisService } from './throttler-storage-redis.service';
import { CustomThrottlerGuard } from './custom-throttler.guard';
import { derivePurposeSecret } from '../utils/jwt-purpose.util';

describe('Phase 24: Distributed Throttler & Auth Shield', () => {
  describe('ThrottlerStorageRedisService (Memory Fallback & Resilience)', () => {
    let storage: ThrottlerStorageRedisService;

    beforeEach(() => {
      // Initialize with no RedisService to test in-memory fallback
      storage = new ThrottlerStorageRedisService(undefined);
    });

    it('should track hits and allow requests within limit', async () => {
      const key = 'test-client-ip-1';
      const ttl = 60000;
      const limit = 5;

      const record1 = await storage.increment(key, ttl, limit, 0, 'auth');
      expect(record1.totalHits).toBe(1);
      expect(record1.isBlocked).toBe(false);
      expect(record1.timeToExpire).toBeGreaterThan(0);

      const record2 = await storage.increment(key, ttl, limit, 0, 'auth');
      expect(record2.totalHits).toBe(2);
      expect(record2.isBlocked).toBe(false);
    });

    it('should block requests when exceeding limit', async () => {
      const key = 'test-client-ip-blocked';
      const ttl = 60000;
      const limit = 3;

      await storage.increment(key, ttl, limit, 0, 'auth'); // 1
      await storage.increment(key, ttl, limit, 0, 'auth'); // 2
      await storage.increment(key, ttl, limit, 0, 'auth'); // 3

      const blockedRecord = await storage.increment(key, ttl, limit, 0, 'auth'); // 4 > 3
      expect(blockedRecord.totalHits).toBe(4);
      expect(blockedRecord.isBlocked).toBe(true);
      expect(blockedRecord.timeToExpire).toBeGreaterThan(0);
    });

    it('should use Redis atomic incr when Redis is connected', async () => {
      const mockRedisClient = {
        get: jest.fn().mockResolvedValue(null),
        incr: jest.fn().mockResolvedValue(1),
        expire: jest.fn().mockResolvedValue(1),
        pttl: jest.fn().mockResolvedValue(59000),
      };

      const mockRedisService = {
        client: mockRedisClient,
        isConnected: true,
      } as any;

      const redisStorage = new ThrottlerStorageRedisService(mockRedisService);
      const res = await redisStorage.increment(
        'user-key-1',
        60000,
        5,
        0,
        'auth',
      );

      expect(mockRedisClient.incr).toHaveBeenCalledWith(
        'throttle:auth:user-key-1',
      );
      expect(mockRedisClient.expire).toHaveBeenCalledWith(
        'throttle:auth:user-key-1',
        60,
      );
      expect(res.totalHits).toBe(1);
      expect(res.isBlocked).toBe(false);
    });
  });

  describe('CustomThrottlerGuard (IP + Email Tracker & Friendly Error)', () => {
    let guard: CustomThrottlerGuard;
    let reflector: Reflector;
    let storage: ThrottlerStorageRedisService;

    beforeEach(async () => {
      storage = new ThrottlerStorageRedisService(undefined);
      reflector = new Reflector();
      guard = new CustomThrottlerGuard(
        { throttlers: [{ name: 'auth', limit: 5, ttl: 60000 }] },
        storage,
        reflector,
      );
      await guard.onModuleInit();
    });

    it('should track Express req.ip instead of raw spoofable X-Forwarded-For header (Ticket 04)', async () => {
      const req = {
        headers: { 'x-forwarded-for': '203.113.131.1' },
        ip: '127.0.0.1',
        body: {},
      };

      const tracker = await (guard as any).getTracker(req);
      expect(tracker).toBe('127.0.0.1');
    });

    it('should combine req.ip and normalized email when logging in', async () => {
      const req = {
        headers: { 'x-forwarded-for': '198.51.100.2' },
        ip: '203.113.131.1',
        body: { email: '  Admin@SkyLux.VN ' },
      };

      const tracker = await (guard as any).getTracker(req);
      expect(tracker).toBe('203.113.131.1:admin@skylux.vn');
    });

    it('should throw 429 HttpException with lockoutSeconds and Vietnamese message', async () => {
      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({ headers: {}, body: {} }),
          getResponse: () => ({ header: jest.fn() }),
        }),
      } as unknown as ExecutionContext;

      const detail = {
        totalHits: 6,
        timeToExpire: 45000, // 45 seconds
        isBlocked: true,
        timeToBlockExpire: 45000,
        limit: 5,
        ttl: 60000,
        key: 'auth:key',
        tracker: 'ip:email',
      };

      try {
        await (guard as any).throwThrottlingException(mockContext, detail);
        fail('Should have thrown HttpException');
      } catch (err: any) {
        expect(err).toBeInstanceOf(HttpException);
        expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
        const response = err.getResponse();
        expect(response.statusCode).toBe(429);
        expect(response.lockoutSeconds).toBe(45);
        expect(response.message).toContain('45 giây');
      }
    });

    it('should bypass auth throttler when endpoint does not have @Throttle auth metadata', async () => {
      const mockContext = {
        getHandler: jest.fn().mockReturnValue(() => {}),
        getClass: jest.fn().mockReturnValue(class MockController {}),
        switchToHttp: () => ({
          getRequest: () => ({ headers: {}, body: {} }),
          getResponse: () => ({ header: jest.fn() }),
        }),
      } as unknown as ExecutionContext;

      // Reflector returns undefined for THROTTLER_LIMIT + 'auth'
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

      const requestProps: any = {
        context: mockContext,
        limit: 5,
        ttl: 60000,
        throttler: { name: 'auth', limit: 5, ttl: 60000 },
        blockDuration: 0,
        getTracker: jest.fn().mockResolvedValue('127.0.0.1'),
        generateKey: jest.fn().mockReturnValue('auth:127.0.0.1'),
      };

      const result = await (guard as any).handleRequest(requestProps);
      expect(result).toBe(true);
    });

    it('should enforce auth throttler when endpoint has @Throttle auth metadata', async () => {
      const mockContext = {
        getHandler: jest.fn().mockReturnValue(() => {}),
        getClass: jest.fn().mockReturnValue(class MockController {}),
        switchToHttp: () => ({
          getRequest: () => ({ headers: {}, body: {}, ip: '127.0.0.1' }),
          getResponse: () => ({ header: jest.fn() }),
        }),
      } as unknown as ExecutionContext;

      // Reflector returns 5 for THROTTLER_LIMIT + 'auth'
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(5);

      const requestProps: any = {
        context: mockContext,
        limit: 5,
        ttl: 60000,
        throttler: { name: 'auth', limit: 5, ttl: 60000 },
        blockDuration: 0,
        getTracker: jest.fn().mockResolvedValue('127.0.0.1'),
        generateKey: jest.fn().mockReturnValue('auth:127.0.0.1'),
      };

      const result = await (guard as any).handleRequest(requestProps);
      expect(result).toBe(true);
    });

    it('should enforce IP-level ceiling to block password spraying across multiple emails from same IP', async () => {
      const ip = '198.51.100.55';
      const mockContext = (email: string) =>
        ({
          getHandler: jest.fn().mockReturnValue(() => {}),
          getClass: jest.fn().mockReturnValue(class MockController {}),
          switchToHttp: () => ({
            getRequest: () => ({
              headers: {},
              body: { email },
              ip,
            }),
            getResponse: () => ({ header: jest.fn() }),
          }),
        }) as unknown as ExecutionContext;

      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(5);

      const makeRequest = async (email: string) => {
        const ctx = mockContext(email);
        const tracker = `${ip}:${email}`;
        return (guard as any).handleRequest({
          context: ctx,
          limit: 5,
          ttl: 60000,
          throttler: { name: 'auth', limit: 5, ttl: 60000 },
          blockDuration: 0,
          getTracker: jest.fn().mockResolvedValue(tracker),
          generateKey: jest.fn().mockReturnValue(`auth:${tracker}`),
        });
      };

      // Attacker tests 20 different victim emails once each (each email count is 1, so per-email limit 5 is not exceeded)
      for (let i = 1; i <= 20; i++) {
        const res = await makeRequest(`victim${i}@example.com`);
        expect(res).toBe(true);
      }

      // The 21st attempt from this IP exceeds the IP ceiling of 20 and is blocked with 429
      await expect(makeRequest('victim21@example.com')).rejects.toThrow(HttpException);
    });

    it('isolates authenticated users behind the same office IP via verified JWT userId', async () => {
      const secret = 'test-jwt-secret-for-throttler';
      const jwtService = new JwtService();
      const configService = {
        get: jest.fn((key: string) =>
          key === 'JWT_SECRET' ? secret : undefined,
        ),
      } as unknown as ConfigService;

      const userAwareGuard = new CustomThrottlerGuard(
        { throttlers: [{ name: 'default', limit: 2, ttl: 60000 }] },
        storage,
        reflector,
        jwtService,
        configService,
      );
      await userAwareGuard.onModuleInit();

      const accessSecret = derivePurposeSecret(secret, 'access');
      const refreshSecret = derivePurposeSecret(secret, 'refresh');
      const tokenUserA = await jwtService.signAsync(
        { id: 'user-a' },
        { secret: accessSecret, expiresIn: '1h' },
      );
      const tokenUserB = await jwtService.signAsync(
        { id: 'user-b' },
        { secret: accessSecret, expiresIn: '1h' },
      );
      const refreshTokenUserA = await jwtService.signAsync(
        { id: 'user-a' },
        { secret: refreshSecret, expiresIn: '7d' },
      );

      const officeIp = '14.161.10.25';

      // Cookie-authenticated requests resolve to user:<id>, not shared office IP
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/dossiers',
          headers: { cookie: `access_token=${tokenUserA}` },
          body: {},
        }),
      ).toBe('user:user-a');

      // Bearer-authenticated POST with body.email still tracks user:<id> (not splintered by email)
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/users',
          headers: { authorization: `Bearer ${tokenUserB}` },
          body: { email: 'newstaff@skylux.vn' },
        }),
      ).toBe('user:user-b');

      // Refresh endpoint verifies refresh_token cookie when access_token is absent/expired
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/auth/refresh',
          headers: { cookie: `refresh_token=${refreshTokenUserA}` },
          body: {},
        }),
      ).toBe('user:user-a');

      // Tampered/forged JWT fails closed to client IP
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/dossiers',
          headers: { cookie: 'access_token=forged.jwt.token' },
          body: {},
        }),
      ).toBe(officeIp);

      // Login endpoint always tracks ip:email even when a valid access_token cookie is present,
      // including case-insensitive / trailing-slash Express paths
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/auth/LOGIN/',
          headers: { cookie: `access_token=${tokenUserA}` },
          body: { email: 'Target@SkyLux.VN' },
        }),
      ).toBe(`${officeIp}:target@skylux.vn`);

      // Refresh endpoint with trailing slash + expired access_token + valid refresh_token isolates per user
      const expiredAccessToken = await jwtService.signAsync(
        { id: 'user-a' },
        { secret: accessSecret, expiresIn: '-10s' },
      );
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/auth/refresh/',
          headers: {
            cookie: `access_token=${expiredAccessToken}; refresh_token=${refreshTokenUserA}`,
          },
          body: {},
        }),
      ).toBe('user:user-a');

      // Expired access_token on regular endpoint fails closed to IP
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/dossiers',
          headers: { cookie: `access_token=${expiredAccessToken}` },
          body: {},
        }),
      ).toBe(officeIp);

      // Wrong-purpose JWT (refresh token placed in access_token cookie) fails closed to IP
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/dossiers',
          headers: { cookie: `access_token=${refreshTokenUserA}` },
          body: {},
        }),
      ).toBe(officeIp);

      // Tampered refresh_token on /api/auth/refresh fails closed to IP
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/auth/refresh',
          headers: { cookie: 'refresh_token=invalid.refresh.jwt' },
          body: {},
        }),
      ).toBe(officeIp);

      // Stale/expired access_token cookie falls back to valid case-insensitive Bearer header
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/dossiers',
          headers: {
            cookie: `access_token=${expiredAccessToken}`,
            authorization: `bearer ${tokenUserB}`,
          },
          body: {},
        }),
      ).toBe('user:user-b');

      // Unauthenticated non-login route cannot splinter IP rate-limit bucket by varying body.email
      expect(
        await (userAwareGuard as any).getTracker({
          ip: officeIp,
          url: '/api/health',
          headers: {},
          body: { email: 'random-bypass@example.com' },
        }),
      ).toBe(officeIp);
    });
  });
});
