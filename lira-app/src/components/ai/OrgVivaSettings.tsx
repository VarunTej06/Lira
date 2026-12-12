import { Building2 } from 'lucide-react';
import { CARD, HEADING } from './VivaSettingsCards';
import { useOrgVivaSettings, type Draft, type FieldMessages } from './useOrgVivaSettings';
import type { AiSettingsView } from '../../services/aiSettingsApi';
import { isHosted } from '../../utils/edition';
import { activeOrg, isOrgAdmin, organisations } from '../../utils/hostedOrg';

const INPUT = 'w-full text-xs border border-lira-border rounded-xl px-2.5 py-2 bg-lira-surface text-lira-text disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-lira-blue';
const NOTE = 'text-3xs text-lira-muted';

function Skeleton() {
  return (
    <div className="space-y-2 animate-pulse" aria-hidden="true">
      <div className="h-4 w-2/3 rounded bg-gray-200" /><div className="h-4 w-1/2 rounded bg-gray-200" /><div className="h-8 w-full rounded-xl bg-gray-200" />
    </div>
  );
}

function Message({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} role="alert" className="text-3xs text-lira-blue-text mt-1">{text}</p> : null;
}

interface PartProps { view: AiSettingsView; draft: Draft; edit: (patch: Partial<Draft>) => void; errors: FieldMessages; off: boolean }

function Switches({ draft, edit, off }: PartProps) {
  return (
    <div className="space-y-2">
      <label className="flex items-start gap-2 text-xs cursor-pointer">
        <input type="checkbox" className="mt-0.5" disabled={off} checked={draft.enabled} onChange={e => edit({ enabled: e.target.checked })} />
        <span className={HEADING}>Turn Viva on for everyone in this workspace</span>
      </label>
      <label className="flex items-start gap-2 text-xs cursor-pointer">
        <input type="checkbox" className="mt-0.5" aria-describedby="org-viva-writes-note" disabled={off || !draft.enabled} checked={draft.writesEnabled} onChange={e => edit({ writesEnabled: e.target.checked })} />
        <span className={HEADING}>Let Viva propose changes (you confirm each one)</span>
      </label>
      <p id="org-viva-writes-note" className={NOTE}>{draft.enabled ? 'Nothing changes until the person confirms it, and every change can be undone.' : 'Turn Viva on first; proposing changes needs it.'}</p>
    </div>
  );
}

function ProviderChoice({ view, draft, edit, errors, off }: PartProps) {
  const choices = [{ id: null, label: 'Server default' }, ...view.platform.providers.map(p => ({ id: p.id, label: `${p.id} (${p.model})` }))];
  return (
    <fieldset className="space-y-1" disabled={off}>
      <legend className={HEADING}>Model provider</legend>
      {choices.map(c => (
        <label key={c.id ?? 'default'} className="flex items-center gap-2 text-xs cursor-pointer">
          <input type="radio" name="org-viva-provider" checked={draft.provider === c.id} onChange={() => edit({ provider: c.id, ...(c.id === null ? { model: '' } : {}) })} />
          {c.label}
        </label>
      ))}
      <Message id="org-viva-provider-error" text={errors.provider} />
      <div>
        <label htmlFor="org-viva-model" className="text-xs font-medium">Model name</label>
        <input id="org-viva-model" type="text" className={INPUT} value={draft.model} disabled={off || draft.provider === null} placeholder={draft.provider === null ? 'Choose a provider first' : 'Leave empty for the provider\'s model'}
          aria-invalid={errors.model ? true : undefined} aria-describedby={errors.model ? 'org-viva-model-error' : undefined} onChange={e => edit({ model: e.target.value })} />
        <Message id="org-viva-model-error" text={errors.model} />
      </div>
    </fieldset>
  );
}

function Budget({ view, draft, edit, errors, off, isOwner }: PartProps & { isOwner: boolean }) {
  const hint = `Empty uses the platform default of ${view.defaultMonthlyTokenBudget.toLocaleString('en-US')} tokens.${isOwner ? '' : ' Only an Owner can set it higher.'}`;
  return (
    <div>
      <label htmlFor="org-viva-budget" className={HEADING}>Monthly token budget</label>
      <input id="org-viva-budget" type="text" inputMode="numeric" className={`${INPUT} mt-1`} value={draft.budget} disabled={off}
        aria-invalid={errors.monthlyTokenBudget ? true : undefined} aria-describedby={errors.monthlyTokenBudget ? 'org-viva-budget-error' : 'org-viva-budget-hint'} onChange={e => edit({ budget: e.target.value })} />
      <p id="org-viva-budget-hint" className={`${NOTE} mt-1`}>{hint}</p>
      <Message id="org-viva-budget-error" text={errors.monthlyTokenBudget} />
    </div>
  );
}

function OrgVivaSettingsCard({ orgId, isOwner }: { orgId: string; isOwner: boolean }) {
  const s = useOrgVivaSettings(orgId, isOwner);
  const { view, draft } = s;
  const off = view !== null && !view.platform.configured;
  return (
    <section aria-label="Viva for this workspace" className={`${CARD} space-y-3`}>
      <div className="flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5 text-lira-blue" aria-hidden="true" /><h4 className={HEADING}>Viva for this workspace</h4></div>
      {s.phase.name === 'loading' && <Skeleton />}
      {s.phase.name === 'error' && (
        <div className="space-y-2">
          <p role="alert" className="text-xs">{s.phase.message}</p>
          <button type="button" onClick={s.retry} className="text-xs text-lira-blue hover:underline font-semibold cursor-pointer">Retry</button>
        </div>
      )}
      {view && draft && (
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); void s.save(); }}>
          {off && <p role="status" className="text-xs bg-lira-blue-light border border-lira-border rounded-xl px-2.5 py-2">Viva is not set up on this server. Ask whoever runs it to add a model provider.</p>}
          <Switches view={view} draft={draft} edit={s.edit} errors={s.fieldErrors} off={off} />
          <ProviderChoice view={view} draft={draft} edit={s.edit} errors={s.fieldErrors} off={off} />
          <Budget view={view} draft={draft} edit={s.edit} errors={s.fieldErrors} off={off} isOwner={isOwner} />
          <p className={NOTE}>Model keys are kept on the server. Nobody enters one here.</p>
          {s.formError && <p role="alert" className="text-xs bg-lira-blue-light border border-lira-border rounded-xl px-2.5 py-2">{s.formError}</p>}
          <div className="flex items-center gap-3">
            <button type="submit" disabled={!s.canSave || off} className="px-3 py-2 bg-lira-blue hover:bg-lira-blue-hover text-lira-on-blue font-semibold text-xs rounded-xl disabled:opacity-60 cursor-pointer">{s.saving ? 'Saving' : 'Save for this workspace'}</button>
            <p role="status" className="text-xs text-lira-muted">{s.saved ? 'Saved for this workspace.' : ''}</p>
          </div>
        </form>
      )}
    </section>
  );
}

/** Hosted edition, Owner and Admin only: the workspace's own Viva choices. Everyone else, and the local edition, see nothing. */
export function OrgVivaSettings() {
  const orgId = activeOrg();
  if (!isHosted() || !orgId || !isOrgAdmin()) return null;
  const isOwner = organisations().find(o => o.orgId === orgId)?.role === 'owner';
  return <OrgVivaSettingsCard orgId={orgId} isOwner={isOwner} />;
}
