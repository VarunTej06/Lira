import { send, type AuthResult } from './authApi';

/**
 * The organisation's own Viva settings in the hosted edition (api/src/ai/settings*.ts). Owner and Admin only: the server
 * decides, so a 403 is an answer here, not an exception. The view names the providers the server offers, never a key.
 */
export interface AiSettingsView {
  enabled: boolean;
  writesEnabled: boolean;
  provider: string | null;
  model: string | null;
  monthlyTokenBudget: number | null;
  defaultMonthlyTokenBudget: number;
  platform: { configured: boolean; providers: { id: string; model: string }[] };
}

/** What may be sent: one field is enough; null clears a choice. */
export type AiSettingsChanges = Partial<Pick<AiSettingsView, 'enabled' | 'writesEnabled' | 'provider' | 'model' | 'monthlyTokenBudget'>>;

export type AiSettingsFailure = 'forbidden' | 'not_found' | 'invalid' | 'failed';
export type AiSettingsResult =
  | { ok: true; view: AiSettingsView }
  | { ok: false; kind: AiSettingsFailure; status: number; message: string; fields?: Record<string, string> };

const isString = (v: unknown): v is string => typeof v === 'string';
const isProvider = (p: unknown): p is { id: string; model: string } => {
  const o = p as { id?: unknown; model?: unknown } | null;
  return typeof o === 'object' && o !== null && isString(o.id) && isString(o.model);
};
const orNull = (v: unknown, is: (x: unknown) => boolean) => v === null || is(v);

/** The server's answer, checked field by field; anything else is not trusted as a view. */
export function narrowView(raw: unknown): AiSettingsView | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const v = raw as Record<string, unknown>;
  const platform = v.platform as { configured?: unknown; providers?: unknown } | null | undefined;
  const providers = Array.isArray(platform?.providers) ? (platform?.providers as unknown[]) : null;
  const providersOk = providers?.every(isProvider) === true;
  const ok = typeof v.enabled === 'boolean' && typeof v.writesEnabled === 'boolean' && orNull(v.provider, isString) && orNull(v.model, isString)
    && orNull(v.monthlyTokenBudget, x => typeof x === 'number') && typeof v.defaultMonthlyTokenBudget === 'number'
    && typeof platform?.configured === 'boolean' && providersOk;
  if (!ok || providers === null) return null;
  return {
    enabled: v.enabled as boolean, writesEnabled: v.writesEnabled as boolean, provider: v.provider as string | null, model: v.model as string | null,
    monthlyTokenBudget: v.monthlyTokenBudget as number | null, defaultMonthlyTokenBudget: v.defaultMonthlyTokenBudget as number,
    platform: { configured: platform?.configured as boolean, providers: providers.filter(isProvider).map(p => ({ id: p.id, model: p.model })) },
  };
}

const KIND: Record<number, AiSettingsFailure> = { 400: 'invalid', 403: 'forbidden', 404: 'not_found', 422: 'invalid' };

function toResult(r: AuthResult<unknown>): AiSettingsResult {
  if (!r.ok) return { ok: false, kind: KIND[r.status] ?? 'failed', status: r.status, message: r.message, fields: r.fields };
  const view = narrowView(r.data);
  return view ? { ok: true, view } : { ok: false, kind: 'failed', status: 200, message: 'The server sent settings Lira does not understand.' };
}

const path = (orgId: string) => `/api/orgs/${encodeURIComponent(orgId)}/ai/settings`;
export const getAiSettings = async (orgId: string) => toResult(await send<unknown>('GET', path(orgId)));
export const putAiSettings = async (orgId: string, changes: AiSettingsChanges) => toResult(await send<unknown>('PUT', path(orgId), changes));
