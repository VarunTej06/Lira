import { BadGatewayException, BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import type { Me } from '../auth/auth.service';
import { CONFIG, type AiProviderConfig, type Config } from '../config';
import { DbService } from '../db/db.service';
import { logLine } from '../observability/log';
import { MetricsService } from '../observability/metrics.service';
import { buildUserMessage, MAX_TICKETS, SYSTEM_PROMPT, type TicketFacts } from './context';
import { AI_HTTP, askProvider, ProviderError, type AiHttp, type ModelAnswer } from './providers';
import type { AskInput } from './schemas';
import { AiSettingsService } from './settings.service';
import type { StoredSettings } from './settings';

export interface AskResult { answer: string; provider: string; model: string }

/**
 * Viva on the server: reads the tickets the caller may see, asks the chosen provider, and gives back words. A model's answer never
 * changes a record, so there is nothing to preview or undo here; changes made through Viva stay in the app, with the person's click.
 */
@Injectable()
export class AiService {
  private readonly config: Config;
  private readonly http: AiHttp;
  private readonly db: DbService;
  private readonly access: AccessService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly settings: AiSettingsService;

  constructor(@Inject(CONFIG) config: Config, @Inject(AI_HTTP) http: AiHttp, @Inject(DbService) db: DbService, @Inject(AccessService) access: AccessService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService, @Inject(AiSettingsService) settings: AiSettingsService) {
    this.config = config;
    this.http = http;
    this.db = db;
    this.access = access;
    this.audit = audit;
    this.metrics = metrics;
    this.settings = settings;
  }

  /** Viva is off for an organisation until an Owner or Admin turns it on. */
  private requireOn(settings: StoredSettings): void {
    if (!settings.enabled) throw new ForbiddenException({ code: 'ai_off', message: 'Viva is turned off for this organisation. An Owner or Admin can turn it on in the AI settings.' });
  }

  /** Which providers the administrator allowed, narrowed to the organisation's choice: names and models only, never keys. */
  async providers(me: Me, orgId: string): Promise<{ id: string; model: string }[]> {
    this.access.role(me, orgId);
    const settings = await this.settings.get(orgId);
    this.requireOn(settings);
    return this.config.ai.providers.filter(p => !settings.provider || p.id === settings.provider).map(p => ({ id: p.id, model: p.id === settings.provider && settings.model ? settings.model : p.model }));
  }

  private chosen(wanted: AskInput['provider'], settings: StoredSettings): AiProviderConfig {
    const all = this.config.ai.providers;
    if (all.length === 0) throw new ServiceUnavailableException({ code: 'ai_not_set_up', message: 'Viva is not set up on this server.' });
    const id = wanted ?? settings.provider ?? all[0].id;
    const found = all.find(p => p.id === id);
    if (!found || (settings.provider && settings.provider !== id)) throw new BadRequestException({ code: 'provider_not_allowed', message: 'That model provider is not enabled here.' });
    return settings.provider === id && settings.model ? { ...found, model: settings.model } : found;
  }

  /** The tickets of one space the caller may view, or of every space they may view. A space they cannot see does not exist for them. */
  private async tickets(me: Me, orgId: string, spaceId: number | undefined): Promise<{ tickets: TicketFacts[]; scope: string }> {
    let spaces: number[] | null = null; // null: every space of the organisation
    let scope = 'all spaces you can see';
    if (spaceId !== undefined) {
      await this.access.require(me, orgId, 'space', spaceId, 'view');
      const space = await this.db.query<{ key: string }>('SELECT key FROM spaces WHERE org_id = $1 AND id = $2', [orgId, spaceId]);
      if (!space.rows[0]) throw new NotFoundException('Not found.');
      spaces = [spaceId];
      scope = `space ${space.rows[0].key}`;
    } else {
      const visible = await this.access.visible(me, orgId, 'space');
      if (visible !== 'all') spaces = [...visible.keys()].map(Number).filter(Number.isInteger);
    }
    const rows = await this.db.query<TicketFacts>(
      `SELECT t.key, t.title, t.type, t.status, t.priority, u.name AS assignee FROM tickets t LEFT JOIN users u ON u.id = t.assignee_id
        WHERE t.org_id = $1 AND ($2::bigint[] IS NULL OR t.space_id = ANY($2::bigint[])) ORDER BY t.updated_at DESC, t.id DESC LIMIT ${MAX_TICKETS}`, [orgId, spaces]);
    return { tickets: rows.rows, scope };
  }

  /** Questions a person may ask in an hour, counted from the audit log so the limit holds across servers. */
  private async requireUnderLimit(me: Me, orgId: string, ip: string): Promise<void> {
    const used = await this.db.query<{ n: string }>(`SELECT count(*) AS n FROM audit_log WHERE actor = $1 AND action = 'ai.ask' AND at > now() - interval '1 hour'`, [me.user.id]);
    if (Number(used.rows[0].n) < this.config.ai.perUserPerHour) return;
    await this.audit.record({ actor: me.user.id, orgId, action: 'ai.limited', outcome: 'denied', sourceIp: ip });
    this.metrics.inc('ai_requests_total', { outcome: 'limited', kind: 'ask' });
    throw new HttpException({ code: 'ai_rate_limited', message: 'You have asked Viva a lot this hour. Try again later.' }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Tokens used this month (UTC) against the budget; once passed, Viva refuses until the month turns. */
  private async requireUnderBudget(me: Me, orgId: string, ip: string, settings: StoredSettings): Promise<void> {
    const used = await this.db.query<{ n: string }>(
      "SELECT COALESCE(sum(input_tokens + output_tokens), 0) AS n FROM ai_usage WHERE org_id = $1 AND month = date_trunc('month', now() AT TIME ZONE 'UTC')::date", [orgId]);
    const budget = settings.monthlyTokenBudget ?? this.config.ai.defaultMonthlyTokenBudget;
    if (Number(used.rows[0].n) < budget) return;
    await this.audit.record({ actor: me.user.id, orgId, action: 'ai.budget', outcome: 'denied', sourceIp: ip, detail: { budget, kind: 'ask' } });
    this.metrics.inc('ai_requests_total', { outcome: 'budget', kind: 'ask' });
    throw new HttpException({ code: 'ai_budget_reached', message: "This organisation has used Viva's token budget for the month. It starts again next month, or an Owner can raise the budget." }, HttpStatus.TOO_MANY_REQUESTS);
  }

  private async recordUsage(orgId: string, provider: string, reply: ModelAnswer): Promise<void> {
    const input = reply.inputTokens ?? 0;
    const output = reply.outputTokens ?? 0;
    await this.db.query(
      `INSERT INTO ai_usage (org_id, month, input_tokens, output_tokens) VALUES ($1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, $2, $3)
       ON CONFLICT (org_id, month) DO UPDATE SET input_tokens = ai_usage.input_tokens + EXCLUDED.input_tokens, output_tokens = ai_usage.output_tokens + EXCLUDED.output_tokens`, [orgId, input, output]);
    this.metrics.inc('ai_tokens_total', { provider, direction: 'input' }, input);
    this.metrics.inc('ai_tokens_total', { provider, direction: 'output' }, output);
  }

  async ask(me: Me, orgId: string, input: AskInput, ip: string): Promise<AskResult> {
    this.access.role(me, orgId);
    const settings = await this.settings.get(orgId);
    this.requireOn(settings);
    const provider = this.chosen(input.provider, settings);
    const { tickets, scope } = await this.tickets(me, orgId, input.spaceId);
    await this.requireUnderLimit(me, orgId, ip);
    await this.requireUnderBudget(me, orgId, ip, settings);
    const started = Date.now();
    const fact = { provider: provider.id, model: provider.model, questionChars: input.question.length, tickets: tickets.length, spaceId: input.spaceId ?? null };
    try {
      const reply = await askProvider(this.http, provider, SYSTEM_PROMPT, buildUserMessage(input.question, tickets, scope));
      this.metrics.observe('ai_request_duration_seconds', { provider: provider.id, outcome: 'ok' }, (Date.now() - started) / 1000);
      await this.recordUsage(orgId, provider.id, reply);
      await this.audit.record({ actor: me.user.id, orgId, action: 'ai.ask', outcome: 'ok', sourceIp: ip, detail: { ...fact, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens } });
      this.metrics.inc('ai_requests_total', { provider: provider.id, outcome: 'ok', kind: 'ask' });
      logLine('info', 'ai.ask', { ...fact, orgId, ms: Date.now() - started, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens });
      return { answer: reply.text, provider: provider.id, model: provider.model };
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      this.metrics.observe('ai_request_duration_seconds', { provider: provider.id, outcome: 'error' }, (Date.now() - started) / 1000);
      await this.audit.record({ actor: me.user.id, orgId, action: 'ai.ask', outcome: 'error', sourceIp: ip, detail: fact });
      this.metrics.inc('ai_requests_total', { provider: provider.id, outcome: 'error', kind: 'ask' });
      logLine('warn', 'ai.ask failed', { ...fact, orgId, ms: Date.now() - started, reason: e.message });
      throw new BadGatewayException({ code: 'ai_unavailable', message: 'Viva could not get an answer. Try again in a moment.' });
    }
  }
}
