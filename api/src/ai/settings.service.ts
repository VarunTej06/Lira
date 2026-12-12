import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { Role } from '../access/org-access';
import { AuditService } from '../audit/audit.service';
import { CONFIG, type Config } from '../config';
import { DbService } from '../db/db.service';
import { logLine } from '../observability/log';
import { changedFields, checkBudgetRaise, type SettingsInput, type StoredSettings } from './settings';

/** What nobody has set: Viva off, no writes, the server's first provider and the platform budget. */
export const DEFAULT_SETTINGS: StoredSettings = { enabled: false, writesEnabled: false, provider: null, model: null, monthlyTokenBudget: null };

interface Row { enabled: boolean; writes_enabled: boolean; provider: string | null; model: string | null; monthly_token_budget: number | null }

export interface SettingsView extends StoredSettings {
  defaultMonthlyTokenBudget: number;
  platform: { configured: boolean; providers: { id: string; model: string }[] };
}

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
    const r = await this.db.query<Row>('SELECT enabled, writes_enabled, provider, model, monthly_token_budget FROM ai_settings WHERE org_id = $1', [orgId]);
    const row = r.rows[0];
    return row ? { enabled: row.enabled, writesEnabled: row.writes_enabled, provider: row.provider, model: row.model, monthlyTokenBudget: row.monthly_token_budget } : DEFAULT_SETTINGS;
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
    const current = await this.get(orgId);
    const defined = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    const merged: StoredSettings = { ...current, ...defined };
    this.validate(role, current, input, merged);
    const fields = changedFields(current, input);
    if (fields.length === 0) return current;
    await this.db.transaction(async client => {
      await client.query(
        `INSERT INTO ai_settings (org_id, enabled, writes_enabled, provider, model, monthly_token_budget, updated_by, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
         ON CONFLICT (org_id) DO UPDATE SET enabled = EXCLUDED.enabled, writes_enabled = EXCLUDED.writes_enabled, provider = EXCLUDED.provider, model = EXCLUDED.model,
           monthly_token_budget = EXCLUDED.monthly_token_budget, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [orgId, merged.enabled, merged.writesEnabled, merged.provider, merged.model, merged.monthlyTokenBudget, actor]);
      await this.audit.record({ actor, orgId, action: 'ai.settings.update', outcome: 'ok', sourceIp: ip, detail: { fields: fields.join(',') } }, client);
    });
    logLine('info', 'ai.settings.update', { orgId, fields: fields.join(',') });
    return merged;
  }
}
