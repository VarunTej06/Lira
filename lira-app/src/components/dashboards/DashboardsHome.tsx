import type React from 'react';
import { useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutDashboard, Plus, Upload } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { alertDialog } from '../common/dialogStore';
import { notifySaved } from '../common/savedToastStore';
import { addDashboard, buildDashboard, normalizeDashboard, useDashboards } from '../../utils/dashboards/store';
import { SCENARIOS } from '../../utils/dashboards/catalog';
import { evaluateGoal, scopeIssues } from '../../utils/dashboards/metrics';
import type { DashboardPlan } from '../../utils/dashboards/promptBuilder';
import { newId } from '../../utils/dashboards/catalog';
import { DashboardCard, DescribeSection, TemplateCard } from './DashboardsHomeParts';
import { useDashboardData } from './useDashboardData';

export const DashboardsHome: React.FC<{ issues: Issue[]; spaces: Space[] }> = ({ issues, spaces }) => {
  const navigate = useNavigate();
  const { dashboards } = useDashboards();
  const ctx = useDashboardData(issues, spaces);
  const fileRef = useRef<HTMLInputElement>(null);

  const sorted = useMemo(() => [...dashboards].sort((a, b) => Number(!!b.starred) - Number(!!a.starred) || b.updatedAt.localeCompare(a.updatedAt)), [dashboards]);
  const alertsFor = (id: string) => {
    const d = dashboards.find(x => x.id === id);
    if (!d?.goals.length) return 0;
    const scoped = scopeIssues(issues, d.filters, ctx);
    return d.goals.filter(g => evaluateGoal(g, scoped, ctx.now).breached).length;
  };

  const make = (p: DashboardPlan) => {
    const d = addDashboard(buildDashboard({ name: p.name, scenario: p.scenario, filters: p.filters, entryIds: p.entries }));
    notifySaved('Dashboard created');
    navigate(`/dashboards/${d.id}`);
  };

  const importFile = async (file: File) => {
    try {
      const raw = JSON.parse(await file.text());
      if (!raw || !Array.isArray(raw.widgets)) throw new Error('not a dashboard');
      const d = normalizeDashboard({ ...raw, id: newId('dash'), widgets: raw.widgets.map((w: { id: string }) => ({ ...w, id: newId('w') })), snapshot: undefined });
      addDashboard(d);
      notifySaved('Dashboard imported');
      navigate(`/dashboards/${d.id}`);
    } catch {
      await alertDialog({ title: 'Could not import', message: 'That file is not a Liraspaces dashboard file. Use a file made with Export, then Dashboard file (JSON).' });
    }
  };

  return (
    <div className="flex-1 min-w-0 overflow-y-auto bg-lira-bg" data-testid="dashboards-home">
      <div className="max-w-[1300px] mx-auto px-4 sm:px-6 py-6 space-y-8">
        <div className="flex flex-wrap items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-lira-blue-light text-lira-blue flex items-center justify-center"><LayoutDashboard className="w-6 h-6" /></span>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-lira-text">Dashboards</h1>
            <p className="text-sm text-lira-muted">See your work the way you need it: pick a goal, choose what to show, and save it.</p>
          </div>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Import a dashboard file" data-testid="import-input" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f); }} />
          <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium border border-lira-border bg-white rounded-lg hover:bg-gray-50 cursor-pointer"><Upload className="w-4 h-4" /> Import</button>
          <button type="button" onClick={() => navigate('/dashboards/new')} data-testid="new-dashboard" className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-lira-on-blue bg-lira-blue hover:bg-lira-blue-hover rounded-lg cursor-pointer"><Plus className="w-4 h-4" /> New dashboard</button>
        </div>

        <DescribeSection spaces={spaces} onCreate={make} onAdjust={plan => navigate('/dashboards/new', { state: { plan } })} />

        {/* Mine */}
        <section aria-labelledby="mine-h">
          <h2 id="mine-h" className="text-sm font-bold uppercase tracking-wider text-lira-muted mb-3">My dashboards <span className="font-normal normal-case">({sorted.length})</span></h2>
          {sorted.length === 0 ? (
            <div className="rounded-xl border border-dashed border-lira-border bg-white/60 p-8 text-center text-sm text-lira-muted" data-testid="no-dashboards">You have no dashboards yet. Start from a template below, describe one above, or choose New dashboard.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="dashboard-cards">
              {sorted.map(d => <DashboardCard key={d.id} dashboard={d} alerts={alertsFor(d.id)} onOpen={() => navigate(`/dashboards/${d.id}`)} />)}
            </div>
          )}
        </section>

        {/* Templates */}
        <section aria-labelledby="tpl-h">
          <h2 id="tpl-h" className="text-sm font-bold uppercase tracking-wider text-lira-muted mb-3">Start from a template</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="template-cards">
            {SCENARIOS.map(s => <TemplateCard key={s.id} scenario={s} onPick={() => navigate(`/dashboards/new?scenario=${s.id}`)} />)}
          </div>
        </section>
      </div>
    </div>
  );
};

