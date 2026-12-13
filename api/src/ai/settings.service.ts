import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { Role } from '../access/org-access';
import { AuditService } from '../audit/audit.service';
import { CONFIG, type Config } from '../config';
import { DbService } from '../db/db.service';
import { logLine } from '../observability/log';
import { changedFields, checkBudgetRaise, mergeSettings, type SettingsInput, type StoredSettings } from './settings';

/** What nobody has set: Viva off, no writes, the server's first provider and the platform budget. */
export const DEFAULT_SETTINGS: StoredSettings = { enabled: false, writesEnabled: false, provider: null, model: null, monthlyTokenBudget: null };

interface Row { enabled: boolean; writes_enabled: boolean; provider: string | null; model: string | null; monthly_token_budget: number | null }

export interface SettingsView extends StoredSettings {
  defaultMonthlyTokenBudget: number;
  platform: { configured: boolean; providers: { id: string; model: string }[] };
}

const READ = 'SELECT enabled, writes_enabled, provider, model, monthly_token_budget FROM ai_settings WHERE org_id = $1';
const READ_LOCKED = `${READ} FOR UPDATE`;
const stored = (row: Row | undefined): StoredSettings => (row ? { enabled: row.enabled, writesEnabled: row.writes_enabled, provider: row.provider, model: row.model, monthlyTokenBudget: row.monthly_token_budget } : DEFAULT_SETTINGS);

/** The organisation's own choices for Viva: on or off, which of the server's providers, and the monthly token budget. */
@Injectable()
export class AiSettingsService {
  private readonly config: Config;
  private readonly db: DbService;
  private readonly audit: AuditService;

  constructor(@Inject(CONFIG) config: Config, @Inject(DbService) db: DbService, @Inject(AuditService) audit: AuditService) {
    this.config = config;
    this.db = db;
    this.audit = audit;
  }

  async get(orgId: string): Promise<StoredSettings> {
    return stored((await this.db.query<Row>(READ, [orgId])).rows[0]);
  }

  /** The settings with what the server offers: names and models only, never a key. */
  view(settings: StoredSettings): SettingsView {
    const providers = this.config.ai.providers.map(p => ({ id: p.id, model: p.model }));
    return { ...settings, defaultMonthlyTokenBudget: this.config.ai.defaultMonthlyTokenBudget, platform: { configured: providers.length > 0, providers } };
  }

  private validate(role: Role, current: StoredSettings, input: SettingsInput, merged: StoredSettings): void {
    if (input.provider && !this.config.ai.providers.some(p => p.id === input.provider)) throw new BadRequestException({ code: 'provider_not_allowed', message: 'That model provider is not enabled on this server.' });
    if (merged.model !== null && merged.provider === null) throw new BadRequestException({ code: 'model_needs_provider', message: 'Choose a provider before a model.' });
    if (input.monthlyTokenBudget !== undefined && !checkBudgetRaise(role, input.monthlyTokenBudget, current.monthlyTokenBudget, this.config.ai.defaultMonthlyTokenBudget)) {
      throw new ForbiddenException({ code: 'budget_owner_only', message: 'Only an Owner can set the budget above the platform default.' });
    }
  }

  async update(orgId: string, actor: string, role: Role, input: SettingsInput, ip: string): Promise<StoredSettings> {
    // The row is locked while the change is merged into it, so two people saving different fields at once both keep theirs.
    const done = await this.db.transaction(async client => {
      await client.query('INSERT INTO ai_settings (org_id) VALUES ($1) ON CONFLICT (org_id) DO NOTHING', [orgId]);
      const current = stored((await client.query<Row>(READ_LOCKED, [orgId])).rows[0]);
      const merged = mergeSettings(current, input);
      this.validate(role, current, input, merged);
      const fields = changedFields(current, merged);
      if (fields.length === 0) return { merged: current, fields };
      await client.query(
        'UPDATE ai_settings SET enabled = $2, writes_enabled = $3, provider = $4, model = $5, monthly_token_budget = $6, updated_by = $7, updated_at = now() WHERE org_id = $1',
        [orgId, merged.enabled, merged.writesEnabled, merged.provider, merged.model, merged.monthlyTokenBudget, actor]);
      await this.audit.record({ actor, orgId, action: 'ai.settings.update', outcome: 'ok', sourceIp: ip, detail: { fields: fields.join(',') } }, client);
      return { merged, fields };
    });
    if (done.fields.length > 0) logLine('info', 'ai.settings.update', { orgId, fields: done.fields.join(',') });
    return done.merged;
  }
}
