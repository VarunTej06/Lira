import { useEffect, useState } from 'react';
import { getAiSettings, putAiSettings, type AiSettingsChanges, type AiSettingsView } from '../../services/aiSettingsApi';
import { reportError } from '../../utils/reportError';

/** What the person has typed or picked; the budget and model stay text until they are checked. */
export interface Draft { enabled: boolean; writesEnabled: boolean; provider: string | null; model: string; budget: string }
export type SettingsField = 'enabled' | 'writesEnabled' | 'provider' | 'model' | 'monthlyTokenBudget';
export type FieldMessages = Partial<Record<SettingsField, string>>;

const FIELD_NAMES: readonly string[] = ['enabled', 'writesEnabled', 'provider', 'model', 'monthlyTokenBudget'];
const MAX_BUDGET = 1_000_000_000;

export const draftOf = (v: AiSettingsView): Draft => ({
  enabled: v.enabled, writesEnabled: v.writesEnabled, provider: v.provider, model: v.model ?? '', budget: v.monthlyTokenBudget === null ? '' : String(v.monthlyTokenBudget),
});

/** The budget as the server wants it: empty means the platform default (null), anything but a whole number in range is undefined. */
export function parseBudget(text: string): number | null | undefined {
  const t = text.trim();
  if (t === '') return null;
  if (!/^\d{1,10}$/.test(t)) return undefined;
  const n = Number(t);
  return n <= MAX_BUDGET ? n : undefined;
}

/** Only what differs from what the server holds, so one save is one small PUT. An unreadable budget is left out; `problems` reports it. */
export function diffSettings(view: AiSettingsView, d: Draft): AiSettingsChanges {
  const changes: AiSettingsChanges = {};
  if (d.enabled !== view.enabled) changes.enabled = d.enabled;
  if (d.writesEnabled !== view.writesEnabled) changes.writesEnabled = d.writesEnabled;
  if (d.provider !== view.provider) changes.provider = d.provider;
  const model = d.model.trim() === '' ? null : d.model.trim();
  if (model !== view.model) changes.model = model;
  const budget = parseBudget(d.budget);
  if (budget !== undefined && budget !== view.monthlyTokenBudget) changes.monthlyTokenBudget = budget;
  return changes;
}

/** Mistakes the page can see before asking the server. An Admin may lower the budget or keep it, never raise it above the default. */
export function problems(view: AiSettingsView, d: Draft, isOwner: boolean): FieldMessages {
  const out: FieldMessages = {};
  const budget = parseBudget(d.budget);
  if (budget === undefined) out.monthlyTokenBudget = 'Enter a whole number of tokens up to 1,000,000,000, or leave it empty for the default.';
  else if (!isOwner && budget !== null && budget > view.defaultMonthlyTokenBudget && budget !== view.monthlyTokenBudget) {
    out.monthlyTokenBudget = `Only an Owner can set this above the default of ${view.defaultMonthlyTokenBudget.toLocaleString('en-US')}.`;
  }
  if (d.model.trim() !== '' && d.provider === null) out.model = 'Choose a provider before a model.';
  return out;
}

type Phase = { name: 'loading' } | { name: 'error'; message: string } | { name: 'ready'; view: AiSettingsView };

/** Loads the organisation's Viva settings and keeps the draft; one explicit save sends only the changed fields. */
export function useOrgVivaSettings(orgId: string, isOwner: boolean) {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [serverFields, setServerFields] = useState<FieldMessages>({});

  useEffect(() => {
    let current = true;
    void getAiSettings(orgId).then(r => {
      if (!current) return;
      if (r.ok) { setPhase({ name: 'ready', view: r.view }); setDraft(draftOf(r.view)); }
      else setPhase({ name: 'error', message: r.kind === 'forbidden' ? 'Only an Owner or Admin can change Viva for this workspace.' : r.message });
    }).catch(reportError('load the Viva settings'));
    return () => { current = false; };
  }, [orgId, attempt]);

  const retry = () => { setPhase({ name: 'loading' }); setAttempt(n => n + 1); };
  const edit = (patch: Partial<Draft>) => {
    setDraft(d => (d ? { ...d, ...patch } : d));
    setSaved(false); setFormError(null); setServerFields({});
  };

  const view = phase.name === 'ready' ? phase.view : null;
  const changes = view && draft ? diffSettings(view, draft) : {};
  const local = view && draft ? problems(view, draft, isOwner) : {};
  const canSave = view !== null && Object.keys(changes).length > 0 && Object.keys(local).length === 0 && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const r = await putAiSettings(orgId, changes);
      if (r.ok) { setPhase({ name: 'ready', view: r.view }); setDraft(draftOf(r.view)); setSaved(true); setFormError(null); setServerFields({}); return; }
      const f = r.fields ?? {};
      const known = (Object.keys(f) as SettingsField[]).filter(k => FIELD_NAMES.includes(k));
      if (known.length) setServerFields(Object.fromEntries(known.map(k => [k, f[k]])));
      else if (r.kind === 'forbidden' && 'monthlyTokenBudget' in changes) setServerFields({ monthlyTokenBudget: r.message });
      else setFormError(r.message);
    } catch (e) {
      reportError('save the Viva settings')(e);
      setFormError('Could not save. Try again in a moment.');
    } finally {
      setSaving(false);
    }
  };

  return { phase, view, draft, edit, retry, save, saving, saved, canSave, formError, fieldErrors: { ...serverFields, ...local } as FieldMessages };
}
