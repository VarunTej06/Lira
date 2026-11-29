import { Video, Trash2, ExternalLink } from 'lucide-react';
import { DatePicker } from '../common/DatePicker';
import { safeHttpUrl } from '../../utils/safeUrl';
import { PLATFORM_LABEL, REPEAT_LABEL, type Platform, type Repeat } from '../../utils/standupUtils';
import { FIELD, LABEL } from './parts';
import { todayStr } from './standupShared';
import type { StandupState } from './useStandup';

export function ScheduledCalls({ saved, removeSaved }: Pick<StandupState, 'saved' | 'removeSaved'>) {
  return (
    <section className="border border-lira-border rounded-2xl overflow-hidden bg-white">
      <header className="px-3 py-2 bg-gray-50 border-b border-lira-border text-xs font-semibold text-lira-text uppercase tracking-wide">Scheduled calls</header>
      {saved.map(c => (
        <div key={c.id} className="flex items-center gap-3 px-3 py-2 border-b border-lira-border last:border-0">
          <Video className="w-4 h-4 text-lira-blue flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-lira-text truncate">{c.title}</div>
            <div className="text-2xs text-lira-muted">{REPEAT_LABEL[c.repeat]} · {c.time} · {c.duration} min · {PLATFORM_LABEL[c.platform]} · {c.memberKeys.length} people</div>
          </div>
          {safeHttpUrl(c.link) && (
            <a href={safeHttpUrl(c.link)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-lira-blue text-lira-on-blue hover:bg-lira-blue-hover">
              Join <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <button aria-label={`Remove ${c.title}`} type="button" onClick={() => removeSaved(c.id)} className="p-1.5 rounded-lg text-lira-muted hover:text-red-600 hover:bg-red-50 cursor-pointer" title="Remove"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      ))}
    </section>
  );
}

export function CallFields(s: StandupState) {
  return (
    <div className="grid sm:grid-cols-2 gap-3">
      <div className="sm:col-span-2">
        <label htmlFor="schedule-tab-title" className={LABEL}>Title</label>
        <input id="schedule-tab-title" className={FIELD} value={s.title} onChange={e => s.setTitle(e.target.value)} />
      </div>
      <div>
        <span className={LABEL}>Start date</span>
        <DatePicker value={s.startDate} min={todayStr()} onChange={s.setStartDate} clearable={false} aria-label="Start date" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="schedule-tab-time" className={LABEL}>Time</label>
          <input id="schedule-tab-time" type="time" className={FIELD} value={s.time} onChange={e => s.setTime(e.target.value)} />
        </div>
        <div>
          <label htmlFor="schedule-tab-length" className={LABEL}>Length</label>
          <select id="schedule-tab-length" className={FIELD} value={s.duration} onChange={e => s.setDuration(Number(e.target.value))}>
            {[10, 15, 20, 30, 45, 60].map(m => <option key={m} value={m}>{m} min</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="schedule-tab-repeats" className={LABEL}>Repeats</label>
        <select id="schedule-tab-repeats" className={FIELD} value={s.repeat} onChange={e => s.setRepeat(e.target.value as Repeat)}>
          {(Object.keys(REPEAT_LABEL) as Repeat[]).map(r => <option key={r} value={r}>{REPEAT_LABEL[r]}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="schedule-tab-meeting-tool-your-team" className={LABEL}>Meeting tool your team uses</label>
        <select id="schedule-tab-meeting-tool-your-team" className={FIELD} value={s.platform} onChange={e => s.setPlatform(e.target.value as Platform)}>
          {(Object.keys(PLATFORM_LABEL) as Platform[]).map(p => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="schedule-tab-meeting-link-optional-paste" className={LABEL}>Meeting link (optional: paste it after creating the invite so “Join” works)</label>
        <input id="schedule-tab-meeting-link-optional-paste" className={FIELD} value={s.link} onChange={e => s.setLink(e.target.value)} placeholder="https://meet.google.com/abc-defg-hij" />
      </div>
    </div>
  );
}
