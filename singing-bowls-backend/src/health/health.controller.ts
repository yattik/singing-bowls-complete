import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

/**
 * Lightweight liveness endpoint used by external uptime monitors to keep the
 * Render free-tier instance warm (it spins down after ~15 min of inactivity).
 *
 * Intentionally does NOT touch the database or any external service so the
 * check stays cheap, and is excluded from rate limiting so frequent pings
 * from a monitor never trip the global throttler.
 *
 * Full path: GET /api/v1/health
 */
@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Liveness check (used by uptime monitors / keep-alive)' })
  @ApiResponse({ status: 200, description: 'Service is up' })
  check() {
    return {
      status: 'ok',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }
}
