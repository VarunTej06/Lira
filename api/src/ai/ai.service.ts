import { Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import type { Me } from '../auth/auth.service';
import { buildUserMessage, SYSTEM_PROMPT } from './context';
import type { AskInput } from './schemas';
import { AiSettingsService } from './settings.service';
import { AiSupportService, type AiCall } from './ai-support.service';

export interface AskResult { answer: string; provider: string; model: string }

/**
 * Viva on the server: reads the tickets the caller may see, asks the chosen provider, and gives back words. An answer here never
 * changes a record; proposals of changes are `AiMessageService`, and nothing is applied by either.
 */
@Injectable()
export class AiService {
  private readonly access: AccessService;
  private readonly settings: AiSettingsService;
  private readonly support: AiSupportService;

  constructor(@Inject(AccessService) access: AccessService, @Inject(AiSettingsService) settings: AiSettingsService, @Inject(AiSupportService) support: AiSupportService) {
    this.access = access;
    this.settings = settings;
    this.support = support;
  }

  /** Which providers the administrator allowed, narrowed to the organisation's choice: names and models only, never keys. */
  async providers(me: Me, orgId: string): Promise<{ id: string; model: string }[]> {
    this.access.role(me, orgId);
    const settings = await this.settings.get(orgId);
    this.support.requireOn(settings);
    return this.support.providers(settings);
  }

  async ask(me: Me, orgId: string, input: AskInput, ip: string): Promise<AskResult> {
    this.access.role(me, orgId);
    const settings = await this.settings.get(orgId);
    this.support.requireOn(settings);
    const provider = this.support.chosen(input.provider, settings);
    const { tickets, scope } = await this.support.context(me, orgId, input.spaceId);
    await this.support.requireUnderLimit(me, orgId, ip, 'ask');
    await this.support.requireUnderBudget(me, orgId, ip, settings, 'ask');
    const call: AiCall = { me, orgId, ip, kind: 'ask', provider, fact: { provider: provider.id, model: provider.model, questionChars: input.question.length, tickets: tickets.length, spaceId: input.spaceId ?? null } };
    const done = await this.support.call(call, SYSTEM_PROMPT, buildUserMessage(input.question, tickets, scope));
    await this.support.finish(call, done);
    return { answer: done.reply.text, provider: provider.id, model: provider.model };
  }
}
