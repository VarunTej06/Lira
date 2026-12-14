import { Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import type { Me } from '../auth/auth.service';
import { checkAgainstContext, parseModelText, type Dropped, type ProposedChange } from './actions';
import { AiSupportService, type AiCall, type AiContext } from './ai-support.service';
import { buildProposalMessage, buildUserMessage, PROPOSAL_SYSTEM_PROMPT, SYSTEM_PROMPT } from './context';
import { answerFor, type MessageResult } from './preview';
import { AiPreviewsService } from './previews.service';
import type { MessageInput } from './schemas';
import { AiSettingsService } from './settings.service';

export const NOT_CLEAR = 'Viva could not make a clear change; nothing was changed.';

interface Settled { reply: string; kept: ProposedChange[]; dropped: Dropped[]; proposed: number }
const NOTHING: Omit<Settled, 'reply'> = { kept: [], dropped: [], proposed: 0 };

/**
 * Viva proposing changes. The model only returns text; this checks it against what the caller was shown and may edit, and keeps
 * what survives as a pending preview. Nothing is applied here: the person's confirmation is a separate request.
 */
@Injectable()
export class AiMessageService {
  private readonly access: AccessService;
  private readonly previews: AiPreviewsService;
  private readonly settings: AiSettingsService;
  private readonly support: AiSupportService;

  constructor(@Inject(AccessService) access: AccessService, @Inject(AiPreviewsService) previews: AiPreviewsService, @Inject(AiSettingsService) settings: AiSettingsService, @Inject(AiSupportService) support: AiSupportService) {
    this.access = access;
    this.previews = previews;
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
    const settled = await this.settle(call, done.reply.text, context);
    const stored = settled.kept.length > 0 ? await this.previews.propose(me, orgId, settled.kept, new Map(context.tickets.map(t => [t.key, t.version]))) : null;
    const previewId = stored === null || stored === 'too_many' ? null : stored.id;
    await this.support.finish(call, done, { proposed: settled.proposed, kept: settled.kept.length, dropped: settled.dropped.length, previewId, previewRefused: stored === 'too_many' });
    return answerFor(settled.reply, settled.kept, settled.dropped, stored);
  }

  private proposalMessage(message: string, context: AiContext): string {
    const keys = (editable: boolean) => context.spaces.filter(s => s.editable === editable).map(s => s.key);
    return buildProposalMessage(message, context.tickets, context.scope, { editable: keys(true), readOnly: keys(false) });
  }

  /** The model's text becomes a reply and checked changes, or a plain refusal. The text itself is never kept: only the reason and counts. */
  private async settle(call: AiCall, text: string, context: AiContext): Promise<Settled> {
    const parsed = parseModelText(text);
    if (parsed.kind === 'prose') return { reply: parsed.reply, ...NOTHING };
    if (parsed.kind === 'rejected') {
      await this.support.rejected(call, parsed.reason);
      return { reply: NOT_CLEAR, ...NOTHING };
    }
    const { reply, changes } = parsed.output;
    const { kept, dropped } = checkAgainstContext(changes, {
      tickets: new Map(context.tickets.map(t => [t.key, t.spaceKey])),
      spaces: new Map(context.spaces.map(s => [s.key, s.editable])),
    });
    return { reply, kept, dropped, proposed: changes.length };
  }
}
