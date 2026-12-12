import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ClientGuard } from '../auth/client.guard';
import { fieldErrors } from '../auth/schemas';
import { SessionGuard, type AuthedRequest } from '../auth/session.guard';
import { AiConfirmService } from './ai-confirm.service';
import { AiMessageService } from './ai-message.service';
import { AiService } from './ai.service';
import { AiUndoService } from './undo.service';
import { askSchema, confirmSchema, messageSchema } from './schemas';
import { undoSchema } from './undo';

@Controller('orgs/:orgId/ai')
@UseGuards(ClientGuard, SessionGuard)
export class AiController {
  private readonly ai: AiService;
  private readonly messages: AiMessageService;
  private readonly confirms: AiConfirmService;
  private readonly undos: AiUndoService;

  constructor(@Inject(AiService) ai: AiService, @Inject(AiMessageService) messages: AiMessageService, @Inject(AiConfirmService) confirms: AiConfirmService, @Inject(AiUndoService) undos: AiUndoService) {
    this.ai = ai;
    this.messages = messages;
    this.confirms = confirms;
    this.undos = undos;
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

  /** An answer, with the changes Viva proposes when the organisation allows writes and the person may edit. Nothing is applied here. */
  @Post('message')
  @HttpCode(200)
  message(@Param('orgId') orgId: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const parsed = messageSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(parsed.error) });
    return this.messages.message(req.me, orgId, parsed.data, req.ip ?? 'unknown');
  }

  /** Applies a stored preview as the person confirming, all or nothing. 404 for one that is not theirs, 410 once expired, 409 when used or when tickets changed since. */
  @Post('confirm')
  @HttpCode(200)
  confirm(@Param('orgId') orgId: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const parsed = confirmSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(parsed.error) });
    return this.confirms.confirm(req.me, orgId, parsed.data, req.ip ?? 'unknown');
  }

  /** Takes back what a confirmed preview did, for the person who confirmed it, within a day, all or nothing. 404 for one that is not theirs, 410 once expired, 409 when used or when a ticket changed since. */
  @Post('undo')
  @HttpCode(200)
  undo(@Param('orgId') orgId: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const parsed = undoSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(parsed.error) });
    return this.undos.undo(req.me, orgId, parsed.data, req.ip ?? 'unknown');
  }
}
