import type React from 'react';
import { useState } from 'react';
import { AlertTriangle, ArrowRight, Copy, FileText, Star, Trash2 } from 'lucide-react';
import type { Space } from '../../types/space';
import { confirmDialog } from '../common/dialogStore';
import { notifySaved } from '../common/savedToastStore';
import { duplicateDashboard, removeDashboard, updateDashboard } from '../../utils/dashboards/store';
import type { Dashboard } from '../../utils/dashboards/types';
import { entryById, scenarioById, type Scenario } from '../../utils/dashboards/catalog';
import { planFromPrompt, type DashboardPlan } from '../../utils/dashboards/promptBuilder';
import { linkProps } from '../../utils/links';
import { ScenarioIcon } from './scenarioIcons';
import { withKeys } from '../../utils/listKeys';

// The parts of the Dashboards home page: the describe-it box, a saved dashboard and a template.

const EXAMPLES = [
  'What is blocked in the current sprint and who is overloaded',
  'My overdue and due soon tickets this week',
  'Bug trend and open bugs by priority',
  'Project and epic progress with the roadmap',
];

interface DescribeProps { spaces: Space[]; onCreate: (plan: DashboardPlan) => void; onAdjust: (plan: DashboardPlan) => void }

/** Say what you want to see; the plan shows what was understood before anything is created. */
export const DescribeSection: React.FC<DescribeProps> = ({ spaces, onCreate, onAdjust }) => {
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<DashboardPlan | null>(null);
  return (
    <section className="rounded-2xl border border-lira-border bg-white p-5" aria-labelledby="describe-h">
      <h2 id="describe-h" className="flex items-center gap-2 text-sm font-bold text-lira-text"><FileText className="w-4 h-4 text-lira-blue" /> Build one from a description</h2>
      <p className="text-xs text-lira-muted mt-0.5">Say what you want to see. Liraspaces picks the widgets and filters, and shows you what it understood before it creates anything.</p>
      <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); if (text.trim()) setPlan(planFromPrompt(text, spaces)); }}>
        <input value={text} onChange={e => { setText(e.target.value); setPlan(null); }} placeholder="For example: what is blocked in this sprint and who is overloaded" aria-label="Describe the dashboard" data-testid="describe-input"
          className="flex-1 min-w-0 text-sm border border-lira-border rounded-lg px-3 py-2.5 bg-white text-lira-text focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue" />
        <button type="submit" disabled={!text.trim()} data-testid="describe-go" className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-lira-on-blue bg-lira-blue hover:bg-lira-blue-hover rounded-lg cursor-pointer disabled:opacity-50"><ArrowRight className="w-4 h-4" /> Plan it</button>
      </form>
      <div className="flex flex-wrap gap-2 mt-3">
        {EXAMPLES.map(x => <button key={x} type="button" onClick={() => { setText(x); setPlan(planFromPrompt(x, spaces)); }} className="px-2.5 py-1 text-xs rounded-full border border-lira-border text-lira-muted hover:text-lira-blue hover:border-lira-blue cursor-pointer">{x}</button>)}
      </div>
      {plan && (
        <div className="mt-4 rounded-xl border border-lira-border bg-lira-blue-light/50 p-4" data-testid="plan-card">
          <h3 className="text-sm font-bold text-lira-text">{plan.name}</h3>
          <ul className="mt-1 text-xs text-lira-muted space-y-0.5">{withKeys(plan.understood).map(({ key, item: u }) => <li key={key}>{u}</li>)}</ul>
          <p className="mt-2 text-xs text-lira-text"><span className="font-semibold">Widgets:</span> {plan.entries.map(id => entryById(id)?.title).filter(Boolean).join(', ')}</p>
          <div className="flex gap-2 mt-3">
            <button type="button" onClick={() => onCreate(plan)} data-testid="plan-create" className="px-4 py-2 text-sm font-semibold text-lira-on-blue bg-lira-blue hover:bg-lira-blue-hover rounded-lg cursor-pointer">Create dashboard</button>
            <button type="button" onClick={() => onAdjust(plan)} className="px-4 py-2 text-sm font-medium border border-lira-border bg-white rounded-lg hover:bg-gray-50 cursor-pointer">Adjust in the wizard</button>
          </div>
        </div>
      )}
    </section>
  );
};

interface CardProps { dashboard: Dashboard; alerts: number; onOpen: () => void }

/** A saved dashboard: open it, and star, duplicate or delete it from the corner. */
export const DashboardCard: React.FC<CardProps> = ({ dashboard: d, alerts, onOpen }) => {
  const sc = scenarioById(d.scenario);
  return (
    <div className="group relative rounded-xl border border-lira-border bg-white p-4 hover:border-lira-blue transition-all" data-testid="dashboard-card">
      <button type="button" onClick={onOpen} {...linkProps(`/dashboards/${d.id}`)} className="w-full text-left cursor-pointer" aria-label={`Open ${d.name}`}>
        <div className="flex items-start gap-3">
          <ScenarioIcon icon={sc.icon} />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-lira-text truncate">{d.name}</h3>
            <p className="text-xs text-lira-muted truncate">{sc.name} · {d.widgets.length} widget{d.widgets.length === 1 ? '' : 's'}</p>
            <p className="text-2xs text-lira-muted mt-1">Updated {new Date(d.updatedAt).toLocaleDateString()}</p>
          </div>
        </div>
        {alerts > 0 && <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-full px-2 py-0.5"><AlertTriangle className="w-3 h-3" />{alerts} alert{alerts === 1 ? '' : 's'}</span>}
      </button>
      <div className="absolute top-3 right-3 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <button type="button" aria-label={d.starred ? 'Remove star' : 'Star'} onClick={() => updateDashboard(d.id, x => ({ ...x, starred: !x.starred }))} className={`p-1.5 rounded hover:bg-gray-100 cursor-pointer ${d.starred ? 'text-yellow-400' : 'text-lira-muted'}`}><Star className="w-3.5 h-3.5" fill={d.starred ? 'currentColor' : 'none'} /></button>
        <button type="button" aria-label="Duplicate" onClick={() => { duplicateDashboard(d.id); notifySaved('Dashboard duplicated'); }} className="p-1.5 rounded hover:bg-gray-100 text-lira-muted cursor-pointer"><Copy className="w-3.5 h-3.5" /></button>
        <button type="button" aria-label="Delete" onClick={async () => { if (await confirmDialog({ title: 'Delete dashboard', message: `Delete "${d.name}"?`, confirmLabel: 'Delete dashboard', tone: 'danger' })) removeDashboard(d.id); }} className="p-1.5 rounded hover:bg-red-50 text-lira-muted hover:text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
      </div>
      {d.starred && <Star className="absolute top-3 right-3 w-3.5 h-3.5 text-yellow-400 group-hover:hidden" fill="currentColor" aria-hidden />}
    </div>
  );
};

export const TemplateCard: React.FC<{ scenario: Scenario; onPick: () => void }> = ({ scenario: s, onPick }) => (
    <button type="button" onClick={onPick} data-testid={`template-${s.id}`}
      className="text-left rounded-xl border border-lira-border bg-white p-4 hover:border-lira-blue transition-all cursor-pointer group">
      <div className="flex items-start gap-3">
        <ScenarioIcon icon={s.icon} />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-lira-text">{s.name}</h3>
          <p className="text-xs text-lira-muted mt-0.5">{s.tagline}</p>
          <p className="text-2xs text-lira-muted mt-1.5">For: {s.audience}</p>
        </div>
        <ArrowRight className="w-4 h-4 text-lira-muted group-hover:text-lira-blue flex-shrink-0 mt-1" />
      </div>
    </button>
);
