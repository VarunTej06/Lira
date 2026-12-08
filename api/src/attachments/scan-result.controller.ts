import { Body, Controller, Headers, HttpCode, Inject, NotFoundException, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import type { AuthedRequest } from '../auth/session.guard';
import { parse } from './attachments.controller';
import { scanResultSchema } from './schemas';
import { ScanAuth } from './scan-auth';
import { ScanService } from './scan.service';

/**
 * Where the malware scan function reports what it found (ADR-0016). It sits outside /api and takes no session: the caller proves
 * itself with an Entra access token (ScanAuth). Without the settings for that, the route does not exist. A refused token gets a bare 401.
 */
@Controller('internal/attachments')
@UseGuards(RateLimitGuard)
export class ScanResultController {
  private readonly auth: ScanAuth;
  private readonly scans: ScanService;

  constructor(@Inject(ScanAuth) auth: ScanAuth, @Inject(ScanService) scans: ScanService) {
    this.auth = auth;
    this.scans = scans;
  }

  @Post('scan-result')
  @HttpCode(204)
  async result(@Headers('authorization') authorization: string | undefined, @Body() body: unknown, @Req() req: AuthedRequest): Promise<void> {
    if (!this.auth.configured) throw new NotFoundException();
    if (!(await this.auth.allows(authorization))) throw new UnauthorizedException();
    await this.scans.apply(parse(scanResultSchema, body), req.ip ?? 'unknown');
  }
}
