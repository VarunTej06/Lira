import { Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import type { Me } from '../auth/auth.service';
import { MetricsService } from '../observability/metrics.service';
import { checkAgainstContext, parseModelText, type Dropped, type ProposedChange } from './actions';
import { AiSupportService, type AiCall, type AiContext } from './ai-support.service';
import { buildProposalMessage, buildUserMessage, PROPOSAL_SYSTEM_PROMPT, SYSTEM_PROMPT } from './context';
import type { MessageInput } from './schemas';
import { AiSettingsService } from './settings.service';

/** Slice 3 turns this into a stored preview with an id and an expiry; for now it only shows what the server would have kept. */
export interface Proposal { changes: ProposedChange[]; dropped: Dropped[] }
export interface MessageResult { reply: string; proposal?: Proposal }

export const NOT_CLEAR = 'Viva could not make a clear change; nothing was changed.';

/**
 * Viva proposing changes. The model only returns text; this checks it against what the caller was shown and may edit, and
 * hands back the result. Nothing is applied and nothing is stored here: the person's confirmation is a later step.
 */
@Injectable()
export class AiMessageService {
  private readonly access: AccessService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly settings: AiSettingsService;
  private readonly support: AiSupportService;

  constructor(@Inject(AccessService) access: AccessService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService, @Inject(AiSettingsService) settings: AiSettingsService, @Inject(AiSupportService) support: AiSupportService) {
    this.access = access;
    this.audit = audit;
    this.metrics = metrics;
    this.settings = settings;
    this.support = support;
  }

  async message(me: Me, orgId: string, input: MessageInput, ip: string): Promise<MessageResult> {
    this.access.role(me, orgId);
    const settings = await this.settings.get(orgId);
    this.support.requireOn(settings);
    const provider = this.support.chosen(input.provider, settings);
    const context = await this.support.context(me, orgId, input.spaceId);
    await this.support.requireUnderLimit(me, orgId, ip, 'message');
    await this.support.requireUnderBudget(me, orgId, ip, settings, 'message');
    const canPropose = settings.writesEnabled && context.spaces.some(s => s.editable);
    const call: AiCall = { me, orgId, ip, kind: 'message', provider, fact: { provider: provider.id, model: provider.model, questionChars: input.message.length, tickets: context.tickets.length, spaceId: input.spaceId ?? null, proposing: canPropose } };
    if (!canPropose) {
      const done = await this.support.call(call, SYSTEM_PROMPT, buildUserMessage(input.message, context.tickets, context.scope));
      await this.support.finish(call, done, { proposed: 0, kept: 0, dropped: 0 });
      return { reply: done.reply.text };
    }
    const done = await this.support.call(call, PROPOSAL_SYSTEM_PROMPT, this.proposalMessage(input.message, context));
    const result = await this.settle(call, done.reply.text, context);
    await this.support.finish(call, done, result.counts);
    return result.answer;
  }

  private proposalMessage(message: string, context: AiContext): string {
    const keys = (editable: boolean) => context.spaces.filter(s => s.editable === editable).map(s => s.key);
    return buildProposalMessage(message, context.tickets, context.scope, { editable: keys(true), readOnly: keys(false) });
  }

  /** The model's text becomes a reply and checked changes, or a plain refusal. The text itself is never kept: only the reason and counts. */
  private async settle(call: AiCall, text: string, context: AiContext): Promise<{ answer: MessageResult; counts: { proposed: number; kept: number; dropped: number } }> {
    const parsed = parseModelText(text);
    if (parsed.kind === 'prose') return { answer: { reply: parsed.reply }, counts: { proposed: 0, kept: 0, dropped: 0 } };
    if (parsed.kind === 'rejected') {
      this.metrics.inc('ai_output_rejected_total', { reason: parsed.reason });
      await this.audit.record({ actor: call.me.user.id, orgId: call.orgId, action: 'ai.preview.reject', outcome: 'denied', sourceIp: call.ip, detail: { reason: parsed.reason } });
      return { answer: { reply: NOT_CLEAR }, counts: { proposed: 0, kept: 0, dropped: 0 } };
    }
    const { reply, changes } = parsed.output;
    const { kept, dropped } = checkAgainstContext(changes, {
      tickets: new Map(context.tickets.map(t => [t.key, t.spaceKey])),
      spaces: new Map(context.spaces.map(s => [s.key, s.editable])),
    });
    const counts = { proposed: changes.length, kept: kept.length, dropped: dropped.length };
    return { answer: changes.length === 0 ? { reply } : { reply, proposal: { changes: kept, dropped } }, counts };
  }
}
