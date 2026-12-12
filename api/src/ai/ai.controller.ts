import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ClientGuard } from '../auth/client.guard';
import { fieldErrors } from '../auth/schemas';
import { SessionGuard, type AuthedRequest } from '../auth/session.guard';
import { AiService } from './ai.service';
import { askSchema } from './schemas';

@Controller('orgs/:orgId/ai')
@UseGuards(ClientGuard, SessionGuard)
export class AiController {
  private readonly ai: AiService;

  constructor(@Inject(AiService) ai: AiService) {
    this.ai = ai;
  }

  /** Which model providers the administrator allowed and the organisation kept. Any member may ask; a stranger to the organisation gets "not found"; Viva off is 403 ai_off. */
  @Get('providers')
  providers(@Param('orgId') orgId: string, @Req() req: AuthedRequest) {
    return this.ai.providers(req.me, orgId);
  }

  @Post('ask')
  @HttpCode(200)
  ask(@Param('orgId') orgId: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const parsed = askSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(parsed.error) });
    return this.ai.ask(req.me, orgId, parsed.data, req.ip ?? 'unknown');
  }
}
