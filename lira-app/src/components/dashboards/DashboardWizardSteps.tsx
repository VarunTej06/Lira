import type React from 'react';
import { useMemo } from 'react';
import { ArrowLeft, ArrowRight, Check, Star } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { FilterMultiSelect } from '../common/FilterMultiSelect';
import { CATALOG, CATEGORY_ORDER, SCENARIOS } from '../../utils/dashboards/catalog';
import type { Scenario } from '../../utils/dashboards/catalog';
import type { DashboardFilters, DateRange, ScenarioId } from '../../utils/dashboards/types';
import { allSprintKeys, currentSprintKey, sprintName } from '../../utils/sprintUtils';
import { ScenarioIcon } from './scenarioIcons';
import { must } from '../../utils/must';

// The four steps of the new-dashboard wizard, the step bar and the Back and Next buttons.

const STEPS = ['Goal', 'Scope', 'Focus', 'Widgets'];
const RANGES: { value: DateRange; label: string }[] = [{ value: 'all', label: 'All time' }, { value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }];
const PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'];
const TYPES = [{ v: 'task', l: 'Tasks' }, { v: 'bug', l: 'Bugs' }, { v: 'subtask', l: 'Subtasks' }, { v: 'epic', l: 'Epics' }];

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

type Option = { value: string; label: string };
const label = (opts: Option[], v: string) => opts.find(o => o.value === v)?.label ?? v;

/** The choices the filters offer, taken from the tickets there are. */
function useWizardOptions(issues: Issue[]) {
  const sprintOptions = useMemo<Option[]>(() => [{ value: 'all', label: 'All sprints' }, { value: 'current', label: `Current (${sprintName(currentSprintKey())})` }, ...allSprintKeys(issues).slice().reverse().map(k => ({ value: k, label: sprintName(k) }))], [issues]);
  const people = useMemo<Option[]>(() => [{ value: 'all', label: 'Everyone' }, { value: 'me', label: 'Just me' }, { value: 'unassigned', label: 'Unassigned' }, ...[...new Set(issues.map(i => i.assignee).filter((n): n is string => !!n))].sort().map(n => ({ value: n, label: n }))], [issues]);
  const labels = useMemo<Option[]>(() => [...new Set(issues.flatMap(i => i.labels || []))].sort().map(l => ({ value: l, label: l })), [issues]);
  return { sprintOptions, people, labels };
}

export const Chip: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode; testId?: string }> = ({ on, onClick, children, testId }) => (
  <button type="button" aria-pressed={on} onClick={onClick} data-testid={testId}
    className={`px-3 py-1.5 text-sm rounded-full border transition-colors cursor-pointer ${on ? 'bg-lira-blue text-lira-on-blue border-lira-blue' : 'border-lira-border text-lira-text hover:bg-gray-50'}`}>{children}</button>
);

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <section className="space-y-2"><div><h3 className="text-sm font-bold text-lira-text">{title}</h3>{hint && <p className="text-xs text-lira-muted">{hint}</p>}</div>{children}</section>
);

export const GoalStep: React.FC<{ scenarioId: ScenarioId; pick: (id: ScenarioId) => void }> = ({ scenarioId, pick }) => (
  <Section title="What do you want to see?" hint="Pick the closest goal. You can change everything in the next steps.">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {SCENARIOS.map(s => (
        <button key={s.id} type="button" onClick={() => pick(s.id)} aria-pressed={scenarioId === s.id} data-testid={`goal-${s.id}`}
          className={`text-left rounded-xl border p-3.5 flex items-start gap-3 transition-all cursor-pointer ${scenarioId === s.id ? 'border-lira-blue ring-1 ring-lira-blue bg-lira-blue-light/40' : 'border-lira-border hover:border-lira-blue'}`}>
          <ScenarioIcon icon={s.icon} className="w-9 h-9" />
          <span className="min-w-0"><span className="block text-sm font-bold text-lira-text">{s.name}</span><span className="block text-xs text-lira-muted">{s.tagline}</span><span className="block text-2xs text-lira-muted mt-1">For: {s.audience}</span></span>
        </button>
      ))}
    </div>
  </Section>
);

interface FilterStepProps { issues: Issue[]; filters: DashboardFilters; set: (p: Partial<DashboardFilters>) => void }

export const ScopeStep: React.FC<FilterStepProps & { spaces: Space[] }> = ({ issues, spaces, filters, set }) => {
  const { sprintOptions } = useWizardOptions(issues);
  return (
    <>
      <Section title="Which spaces?" hint="Leave all off to include every space.">
        <div className="flex flex-wrap gap-2">
          {spaces.filter(s => s.id).map(s => <Chip key={s.id} on={filters.spaceIds.includes(must(s.id))} onClick={() => set({ spaceIds: toggle(filters.spaceIds, must(s.id)) })} testId={`space-${s.key}`}>{s.name}</Chip>)}
        </div>
      </Section>
      <Section title="Which sprint?">
        <FilterMultiSelect single label="Sprint" valueLabel={label(sprintOptions, filters.sprint)} options={sprintOptions} selected={[filters.sprint]} onToggle={v => set({ sprint: v })} />
      </Section>
      <Section title="How far back?" hint="Open work always counts. This limits finished work to the period.">
        <div className="flex flex-wrap gap-2">{RANGES.map(r => <Chip key={r.value} on={filters.range === r.value} onClick={() => set({ range: r.value })} testId={`range-${r.value}`}>{r.label}</Chip>)}</div>
      </Section>
    </>
  );
};

export const FocusStep: React.FC<FilterStepProps> = ({ issues, filters, set }) => {
  const { people, labels } = useWizardOptions(issues);
  return (
    <>
      <Section title="Whose work?">
        <FilterMultiSelect single label="People" valueLabel={label(people, filters.assignee)} options={people} selected={[filters.assignee]} onToggle={v => set({ assignee: v })} />
      </Section>
      <Section title="Priority" hint="Leave all off for every priority.">
        <div className="flex flex-wrap gap-2">{PRIORITIES.map(p => <Chip key={p} on={filters.priorities.includes(p)} onClick={() => set({ priorities: toggle(filters.priorities, p) })}>{p.charAt(0).toUpperCase() + p.slice(1)}</Chip>)}</div>
      </Section>
      <Section title="Ticket types">
        <div className="flex flex-wrap gap-2">{TYPES.map(t => <Chip key={t.v} on={filters.types.includes(t.v)} onClick={() => set({ types: toggle(filters.types, t.v) })}>{t.l}</Chip>)}</div>
      </Section>
      <Section title="Labels">
        <FilterMultiSelect label="Labels" options={labels} selected={filters.labels} onToggle={v => set({ labels: toggle(filters.labels, v) })} onClear={() => set({ labels: [] })} searchable searchPlaceholder="Search labels" emptyText="No labels yet" />
      </Section>
    </>
  );
};

interface WidgetsStepProps { scenario: Scenario; name: string; onName: (name: string) => void; entries: string[]; setEntries: (update: (entries: string[]) => string[]) => void }

export const WidgetsStep: React.FC<WidgetsStepProps> = ({ scenario, name, onName, entries, setEntries }) => {
  const recommended = new Set(scenario.widgets);
  return (
    <>
      <Section title="Name your dashboard">
        <input value={name} onChange={e => onName(e.target.value)} aria-label="Dashboard name" data-testid="wizard-name" placeholder={scenario.name}
          className="w-full text-sm border border-lira-border rounded-lg px-3 py-2.5 bg-white text-lira-text focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue" />
      </Section>
      <Section title="Choose the widgets" hint={`${entries.length} selected. Widgets marked recommended fit "${scenario.name}". You can add, remove and rearrange later.`}>
        <div className="space-y-4 max-h-[48vh] overflow-y-auto pr-1" data-testid="wizard-widgets">
          {CATEGORY_ORDER.map(cat => (
            <div key={cat}>
              <h4 className="text-2xs font-bold uppercase tracking-wider text-lira-muted mb-1.5">{cat}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {CATALOG.filter(c => c.category === cat).map(c => {
                  const on = entries.includes(c.id);
                  return (
                    <label key={c.id} className={`flex items-start gap-2.5 rounded-lg border px-2.5 py-2 cursor-pointer transition-colors ${on ? 'border-lira-blue bg-lira-blue-light/40' : 'border-lira-border hover:bg-gray-50'}`}>
                      <input type="checkbox" className="mt-0.5" checked={on} onChange={() => setEntries(e => toggle(e, c.id))} data-testid={`pick-${c.id}`} />
                      <span className="min-w-0"><span className="flex items-center gap-1.5 text-sm font-medium text-lira-text">{c.title}{recommended.has(c.id) && <span className="inline-flex items-center gap-0.5 text-4xs font-bold uppercase px-1 py-0.5 rounded bg-emerald-100 text-emerald-700"><Star className="w-2.5 h-2.5" />recommended</span>}</span><span className="block text-xs text-lira-muted">{c.description}</span></span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
};

/** The four numbered steps; any of them can be clicked. */
export const StepBar: React.FC<{ step: number; onStep: (i: number) => void }> = ({ step, onStep }) => (
  <ol className="flex flex-wrap items-center gap-2" aria-label="Steps">
    {STEPS.map((s, i) => (
      <li key={s} className="flex items-center gap-2">
        <button type="button" onClick={() => onStep(i)} aria-current={i === step ? 'step' : undefined} data-testid={`step-${i}`}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium cursor-pointer ${i === step ? 'bg-lira-blue text-lira-on-blue' : i < step ? 'bg-emerald-50 text-emerald-700' : 'bg-white border border-lira-border text-lira-muted'}`}>
          <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-xs">{i < step ? <Check className="w-3 h-3" /> : i + 1}</span>{s}
        </button>
        {i < STEPS.length - 1 && <span className="w-4 h-px bg-lira-border" />}
      </li>
    ))}
  </ol>
);

interface FooterProps { step: number; onBack: () => void; onNext: () => void; onCreate: () => void }

export const WizardFooter: React.FC<FooterProps> = ({ step, onBack, onNext, onCreate }) => (
  <div className="flex items-center justify-between pt-2 border-t border-lira-border">
    <button type="button" disabled={step === 0} onClick={onBack} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-lira-muted hover:text-lira-text disabled:opacity-40 cursor-pointer"><ArrowLeft className="w-4 h-4" /> Back</button>
    {step < STEPS.length - 1 ? (
      <button type="button" onClick={onNext} data-testid="wizard-next" className="flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-lira-on-blue bg-lira-blue hover:bg-lira-blue-hover rounded-lg cursor-pointer">Next <ArrowRight className="w-4 h-4" /></button>
    ) : (
      <button type="button" onClick={onCreate} data-testid="wizard-create" className="flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-lira-on-blue bg-lira-blue hover:bg-lira-blue-hover rounded-lg cursor-pointer"><Check className="w-4 h-4" /> Create dashboard</button>
    )}
  </div>
);
