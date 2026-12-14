import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import type { Me } from '../auth/auth.service';
import { AiApplyService } from './apply.service';
import { AiPreviewsService } from './previews.service';
import { AiUndoService } from './undo.service';
import type { ConfirmInput } from './schemas';
import { AiSettingsService } from './settings.service';
import { AiSupportService } from './ai-support.service';
import { logLine } from '../observability/log';

export interface ConfirmResult {
  previewId: string;
  applied: { changes: number; created: { id: number; key: string }[]; updated: { id: number; key: string; version: number }[] };
  /** What to send to `/ai/undo`, and until when it works. */
  undoId: string;
  undoUntil: string;
}

/** The person confirming what Viva proposed. Everything the preview says is applied as that person, as they are now, or nothing is. */
@Injectable()
export class AiConfirmService {
  private readonly access: AccessService;
  private readonly settings: AiSettingsService;
  private readonly support: AiSupportService;
  private readonly previews: AiPreviewsService;
  private readonly apply: AiApplyService;
  private readonly undo: AiUndoService;

  constructor(@Inject(AccessService) access: AccessService, @Inject(AiSettingsService) settings: AiSettingsService, @Inject(AiSupportService) support: AiSupportService, @Inject(AiPreviewsService) previews: AiPreviewsService, @Inject(AiApplyService) apply: AiApplyService, @Inject(AiUndoService) undo: AiUndoService) {
    this.access = access;
    this.settings = settings;
    this.support = support;
    this.previews = previews;
    this.apply = apply;
    this.undo = undo;
  }

  async confirm(me: Me, orgId: string, input: ConfirmInput, ip: string): Promise<ConfirmResult> {
    this.access.role(me, orgId);
    await this.support.requireUnderConfirmLimit(me, orgId, ip);
    const settings = await this.settings.get(orgId);
    this.support.requireOn(settings);
    if (!settings.writesEnabled) throw new ForbiddenException({ code: 'ai_writes_off', message: 'Viva may not change tickets in this organisation. An Owner or Admin can allow it in the AI settings.' });
    const who = { me, orgId, ip };
    const { applied, kept } = await this.previews.consume(who, input.previewId, async (preview, tx) => {
      const done = await this.apply.apply(tx, { ...who, preview });
      return { applied: done, kept: await this.undo.keep(tx, who, preview.id, done) };
    });
    // The changes are committed: a failure telling open pages must not turn into an error that hides the undo id.
    await this.apply.announce(orgId, applied).catch((e: unknown) => logLine('warn', 'ai.confirm announce failed', { orgId, previewId: input.previewId, reason: e instanceof Error ? e.name : 'unknown' }));
    return {
      previewId: input.previewId,
      applied: { changes: applied.changes, created: applied.created.map(({ id, key }) => ({ id, key })), updated: applied.updated.map(({ id, key, version }) => ({ id, key, version })) },
      undoId: kept.id,
      undoUntil: kept.expiresAt.toISOString(),
    };
  }
}
