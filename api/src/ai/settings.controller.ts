import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Inject, Param, Put, Req, UseGuards } from '@nestjs/common';
import { isAdminRole } from '../access/access.service';
import { roleIn } from '../access/org-access';
import { ClientGuard } from '../auth/client.guard';
import { fieldErrors } from '../auth/schemas';
import { SessionGuard, type AuthedRequest } from '../auth/session.guard';
import { settingsSchema } from './settings';
import { AiSettingsService, type SettingsView } from './settings.service';

/** An organisation's own Viva settings. Owner and Admin only; anyone else is told they have no access, and a stranger to the organisation gets "not found". */
@Controller('orgs/:orgId/ai/settings')
@UseGuards(ClientGuard, SessionGuard)
export class AiSettingsController {
  private readonly settings: AiSettingsService;

  constructor(@Inject(AiSettingsService) settings: AiSettingsService) {
    this.settings = settings;
  }

  @Get()
  async get(@Param('orgId') orgId: string, @Req() req: AuthedRequest): Promise<SettingsView> {
    if (!isAdminRole(roleIn(req.me, orgId))) throw new ForbiddenException('You do not have access to this.');
    return this.settings.view(await this.settings.get(orgId));
  }

  @Put()
  @HttpCode(200)
  async put(@Param('orgId') orgId: string, @Body() body: unknown, @Req() req: AuthedRequest): Promise<SettingsView> {
    const role = roleIn(req.me, orgId);
    if (!isAdminRole(role)) throw new ForbiddenException('You do not have access to this.');
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(parsed.error) });
    return this.settings.view(await this.settings.update(orgId, req.me.user.id, role, parsed.data, req.ip ?? 'unknown'));
  }
}
