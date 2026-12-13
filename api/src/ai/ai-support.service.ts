import { BadGatewayException, BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AccessService, atLeast, type Level } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import type { Me } from '../auth/auth.service';
import { CONFIG, type AiProviderConfig, type Config } from '../config';
import { DbService } from '../db/db.service';
import { logLine } from '../observability/log';
import { MetricsService } from '../observability/metrics.service';
import { MAX_TICKETS, type TicketFacts } from './context';
import { AI_HTTP, askProvider, MAX_OUTPUT_TOKENS, MESSAGE_MAX_OUTPUT_TOKENS, ProviderError, type AiHttp, type ModelAnswer } from './providers';
import type { StoredSettings } from './settings';

export type AiKind = 'ask' | 'message';
/** `version` is what the ticket was when the model was shown it; it never goes to the model. */
export interface ContextTicket extends TicketFacts { spaceKey: string; version: number }
export interface ContextSpace { key: string; editable: boolean }
export interface AiContext { tickets: ContextTicket[]; scope: string; spaces: ContextSpace[] }
export type AuditFact = Record<string, string | number | boolean | null>;
/** Who is calling, for which organisation, with which provider, and the facts (never text) that go to the audit row of this call. */
export interface AiCall { me: Me; orgId: string; ip: string; kind: AiKind; provider: AiProviderConfig; fact: AuditFact }

/** What `ask` and `message` share: the off switch, the provider choice, what the caller may see, the hourly limit, the budget, and the call itself. */
@Injectable()
export class AiSupportService {
  private readonly config: Config;
  private readonly http: AiHttp;
  private readonly db: DbService;
  private readonly access: AccessService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;

  constructor(@Inject(CONFIG) config: Config, @Inject(AI_HTTP) http: AiHttp, @Inject(DbService) db: DbService, @Inject(AccessService) access: AccessService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService) {
    this.config = config;
    this.http = http;
    this.db = db;
    this.access = access;
    this.audit = audit;
    this.metrics = metrics;
  }

  /** Viva is off for an organisation until an Owner or Admin turns it on. */
  requireOn(settings: StoredSettings): void {
    if (!settings.enabled) throw new ForbiddenException({ code: 'ai_off', message: 'Viva is turned off for this organisation. An Owner or Admin can turn it on in the AI settings.' });
  }

  providers(settings: StoredSettings): { id: string; model: string }[] {
    return this.config.ai.providers.filter(p => !settings.provider || p.id === settings.provider).map(p => ({ id: p.id, model: p.id === settings.provider && settings.model ? settings.model : p.model }));
  }

  chosen(wanted: string | undefined, settings: StoredSettings): AiProviderConfig {
    const all = this.config.ai.providers;
    if (all.length === 0) throw new ServiceUnavailableException({ code: 'ai_not_set_up', message: 'Viva is not set up on this server.' });
    const id = wanted ?? settings.provider ?? all[0].id;
    const found = all.find(p => p.id === id);
    if (!found || (settings.provider && settings.provider !== id)) throw new BadRequestException({ code: 'provider_not_allowed', message: 'That model provider is not enabled here.' });
    return settings.provider === id && settings.model ? { ...found, model: settings.model } : found;
  }

  /** The tickets of one space the caller may view, or of every space they may view, and which of those spaces they may edit. A space they cannot see does not exist for them. */
  async context(me: Me, orgId: string, spaceId: number | undefined): Promise<AiContext> {
    let levels: 'all' | Map<string, Level>;
    if (spaceId === undefined) levels = await this.access.visible(me, orgId, 'space');
    else levels = new Map([[String(spaceId), await this.access.require(me, orgId, 'space', spaceId, 'view')]]);
    const ids = levels === 'all' ? null : [...levels.keys()].map(Number).filter(Number.isInteger);
    const spaces = await this.db.query<{ id: string; key: string }>('SELECT id, key FROM spaces WHERE org_id = $1 AND ($2::bigint[] IS NULL OR id = ANY($2::bigint[])) ORDER BY key', [orgId, ids]);
    if (spaceId !== undefined && !spaces.rows[0]) throw new NotFoundException('Not found.');
    const rows = await this.db.query<ContextTicket>(
      `SELECT t.key, t.title, t.type, t.status, t.priority, u.name AS assignee, s.key AS "spaceKey", t.version FROM tickets t JOIN spaces s ON s.id = t.space_id AND s.org_id = t.org_id LEFT JOIN users u ON u.id = t.assignee_id
        WHERE t.org_id = $1 AND ($2::bigint[] IS NULL OR t.space_id = ANY($2::bigint[])) ORDER BY t.updated_at DESC, t.id DESC LIMIT ${MAX_TICKETS}`, [orgId, ids]);
    return {
      tickets: rows.rows,
      scope: spaceId === undefined ? 'all spaces you can see' : `space ${spaces.rows[0].key}`,
      spaces: spaces.rows.map(s => ({ key: s.key, editable: levels === 'all' || atLeast(levels.get(s.id) ?? 'none', 'edit') })),
    };
  }

  /** Questions and messages a person may send in an hour, both counted from the audit log so the limit holds across servers. */
  async requireUnderLimit(me: Me, orgId: string, ip: string, kind: AiKind): Promise<void> {
    const used = await this.db.query<{ n: string }>(`SELECT count(*) AS n FROM audit_log WHERE actor = $1 AND action IN ('ai.ask', 'ai.message') AND at > now() - interval '1 hour'`, [me.user.id]);
    if (Number(used.rows[0].n) < this.config.ai.perUserPerHour) return;
    await this.audit.record({ actor: me.user.id, orgId, action: 'ai.limited', outcome: 'denied', sourceIp: ip });
    this.metrics.inc('ai_requests_total', { outcome: 'limited', kind });
    throw new HttpException({ code: 'ai_rate_limited', message: 'You have asked Viva a lot this hour. Try again later.' }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Confirmations and undos a person may make in an hour, counted together from the audit log like the questions. */
  async requireUnderConfirmLimit(me: Me, orgId: string, ip: string): Promise<void> {
    const used = await this.db.query<{ n: string }>("SELECT count(*) AS n FROM audit_log WHERE actor = $1 AND action IN ('ai.confirm', 'ai.undo') AND at > now() - interval '1 hour'", [me.user.id]);
    if (Number(used.rows[0].n) < this.config.ai.confirmPerUserPerHour) return;
    await this.audit.record({ actor: me.user.id, orgId, action: 'ai.limited', outcome: 'denied', sourceIp: ip, detail: { kind: 'confirm' } });
    this.metrics.inc('ai_previews_total', { outcome: 'limited' });
    throw new HttpException({ code: 'ai_rate_limited', message: 'You have confirmed or undone a lot of Viva changes this hour. Try again later.' }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Tokens used this month (UTC) against the budget; once passed, Viva refuses until the month turns. */
  async requireUnderBudget(me: Me, orgId: string, ip: string, settings: StoredSettings, kind: AiKind): Promise<void> {
    const used = await this.db.query<{ n: string }>(
      "SELECT COALESCE(sum(input_tokens + output_tokens), 0) AS n FROM ai_usage WHERE org_id = $1 AND month = date_trunc('month', now() AT TIME ZONE 'UTC')::date", [orgId]);
    const budget = settings.monthlyTokenBudget ?? this.config.ai.defaultMonthlyTokenBudget;
    if (Number(used.rows[0].n) < budget) return;
    await this.audit.record({ actor: me.user.id, orgId, action: 'ai.budget', outcome: 'denied', sourceIp: ip, detail: { budget, kind } });
    this.metrics.inc('ai_requests_total', { outcome: 'budget', kind });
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

  /** Asks the provider and counts the tokens. A provider failure is audited and becomes 502 with no provider text. Returns when the call began, for `finish`. */
  async call(c: AiCall, system: string, user: string): Promise<{ reply: ModelAnswer; started: number }> {
    const started = Date.now();
    const action = `ai.${c.kind}`;
    try {
      const reply = await askProvider(this.http, c.provider, system, user, c.kind === 'message' ? MESSAGE_MAX_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS);
      this.metrics.observe('ai_request_duration_seconds', { provider: c.provider.id, outcome: 'ok' }, (Date.now() - started) / 1000);
      await this.recordUsage(c.orgId, c.provider.id, reply);
      return { reply, started };
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      this.metrics.observe('ai_request_duration_seconds', { provider: c.provider.id, outcome: 'error' }, (Date.now() - started) / 1000);
      await this.audit.record({ actor: c.me.user.id, orgId: c.orgId, action, outcome: 'error', sourceIp: c.ip, detail: c.fact });
      this.metrics.inc('ai_requests_total', { provider: c.provider.id, outcome: 'error', kind: c.kind });
      logLine('warn', `${action} failed`, { ...c.fact, orgId: c.orgId, ms: Date.now() - started, reason: e.message });
      throw new BadGatewayException({ code: 'ai_unavailable', message: 'Viva could not get an answer. Try again in a moment.' });
    }
  }

  /** The model's output was not a proposal we can read: the reason is audited and counted, the text is never kept. */
  async rejected(c: AiCall, reason: string): Promise<void> {
    this.metrics.inc('ai_output_rejected_total', { reason });
    await this.audit.record({ actor: c.me.user.id, orgId: c.orgId, action: 'ai.preview.reject', outcome: 'denied', sourceIp: c.ip, detail: { reason } });
  }

  /** The audit row, the metric and the log line of a call that worked. `extra` adds counts, never text. */
  async finish(c: AiCall, done: { reply: ModelAnswer; started: number }, extra: AuditFact = {}): Promise<void> {
    const detail = { ...c.fact, ...extra, inputTokens: done.reply.inputTokens, outputTokens: done.reply.outputTokens };
    await this.audit.record({ actor: c.me.user.id, orgId: c.orgId, action: `ai.${c.kind}`, outcome: 'ok', sourceIp: c.ip, detail });
    this.metrics.inc('ai_requests_total', { provider: c.provider.id, outcome: 'ok', kind: c.kind });
    logLine('info', `ai.${c.kind}`, { ...detail, orgId: c.orgId, ms: Date.now() - done.started });
  }
}
