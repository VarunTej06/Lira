import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { notifySaved } from '../common/savedToastStore';
import { addDashboard, buildDashboard } from '../../utils/dashboards/store';
import { scenarioById, scenarioFilters, widgetFromEntry } from '../../utils/dashboards/catalog';
import type { DashboardFilters, ScenarioId } from '../../utils/dashboards/types';
import type { DashboardPlan } from '../../utils/dashboards/promptBuilder';
import { DashboardGrid } from './DashboardGrid';
import { FocusStep, GoalStep, ScopeStep, StepBar, WidgetsStep, WizardFooter } from './DashboardWizardSteps';
import { useDashboardData } from './useDashboardData';

/** Four steps: what do you want to see, which work, whose work, which widgets. A live preview shows the result. */
export const DashboardWizard: React.FC<{ issues: Issue[]; spaces: Space[] }> = ({ issues, spaces }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const ctx = useDashboardData(issues, spaces);
  const incoming = (location.state as { plan?: DashboardPlan } | null)?.plan;
  const fromUrl = new URLSearchParams(location.search).get('scenario') as ScenarioId | null;

  const [step, setStep] = useState(() => (incoming || fromUrl ? 1 : 0));
  const [scenarioId, setScenarioId] = useState<ScenarioId>(() => incoming?.scenario ?? fromUrl ?? 'executive');
  const [filters, setFilters] = useState<DashboardFilters>(() => incoming?.filters ?? scenarioFilters(scenarioById(fromUrl ?? 'executive')));
  const [entries, setEntries] = useState<string[]>(() => incoming?.entries ?? scenarioById(fromUrl ?? 'executive').widgets);
  const [name, setName] = useState(() => incoming?.name ?? (fromUrl ? scenarioById(fromUrl).name : ''));
  const nameEdited = useRef(!!incoming);

  const scenario = scenarioById(scenarioId);
  const pick = (id: ScenarioId) => {
    const s = scenarioById(id);
    setScenarioId(id);
    setFilters(scenarioFilters(s));
    setEntries(s.widgets);
    if (!nameEdited.current) setName(s.name);
  };
  useEffect(() => { if (!name && !nameEdited.current) setName(scenario.name); }, [name, scenario.name]);

  const editName = (value: string) => { nameEdited.current = true; setName(value); };
  const set = (p: Partial<DashboardFilters>) => setFilters(f => ({ ...f, ...p }));
  const preview = useMemo(() => ({
    ...buildDashboard({ name: name || scenario.name, scenario: scenarioId, filters, entryIds: [] }),
    widgets: entries.map(id => widgetFromEntry(id)).filter((w): w is NonNullable<typeof w> => !!w),
  }), [name, scenario.name, scenarioId, filters, entries]);

  const create = () => {
    const d = addDashboard(buildDashboard({ name: name.trim() || scenario.name, scenario: scenarioId, filters, entryIds: entries }));
    notifySaved('Dashboard created');
    navigate(`/dashboards/${d.id}`);
  };

  return (
    <div className="flex-1 min-w-0 overflow-y-auto bg-lira-bg" data-testid="dashboard-wizard">
      <div className="max-w-[1300px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate('/dashboards')} aria-label="Back to dashboards" className="p-1.5 rounded-lg hover:bg-gray-100 text-lira-muted cursor-pointer"><ArrowLeft className="w-4 h-4" /></button>
          <h1 className="text-xl font-bold text-lira-text">New dashboard</h1>
        </div>

        <StepBar step={step} onStep={setStep} />

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)] gap-6">
          <div className="rounded-2xl border border-lira-border bg-white p-5 sm:p-6 space-y-6 self-start">
            {step === 0 && <GoalStep scenarioId={scenarioId} pick={pick} />}
            {step === 1 && <ScopeStep issues={issues} spaces={spaces} filters={filters} set={set} />}
            {step === 2 && <FocusStep issues={issues} filters={filters} set={set} />}
            {step === 3 && <WidgetsStep scenario={scenario} name={name} onName={editName} entries={entries} setEntries={setEntries} />}

            <WizardFooter step={step} onBack={() => setStep(s => s - 1)} onNext={() => setStep(s => s + 1)} onCreate={create} />
          </div>

          {/* Live preview: the real widgets, shown small */}
          <aside aria-label="Preview" className="self-start rounded-2xl border border-lira-border bg-white p-3 hidden md:block" data-testid="wizard-preview">
            <h2 className="text-xs font-bold uppercase tracking-wider text-lira-muted px-1 pb-2">Preview</h2>
            <div className="overflow-hidden rounded-lg border border-lira-border bg-lira-bg" style={{ height: 520 }}>
              <div className="overflow-y-auto h-full">
                <div style={{ width: '200%', transform: 'scale(0.5)', transformOrigin: 'top left', pointerEvents: 'none' }} aria-hidden>
                  <div className="p-4">
                    <DashboardGrid dashboard={preview} ctx={ctx} onDrill={() => {}} onOpenIssue={() => {}} />
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

