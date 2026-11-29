import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Layers, User, Tag, Calendar, Eye } from 'lucide-react';
import type { BoardSettingsConfig } from '../../../utils/boardSettings';

interface FieldsProps {
  config: BoardSettingsConfig;
  setConfig: Dispatch<SetStateAction<BoardSettingsConfig>>;
}

const DENSITIES = [
  { value: 'comfortable', label: 'Comfortable', desc: 'Spacious cards with full metadata & labels' },
  { value: 'compact', label: 'Compact', desc: 'Dense card view with slim padding' },
] as const;

const BADGES: { key: 'showStoryPoints' | 'showEpicBadge' | 'showDueDate' | 'showAssignee' | 'showPriority'; label: string; desc: string; icon: ReactNode }[] = [
  { key: 'showStoryPoints', label: 'Story points badge', desc: 'Display estimated points on card footer', icon: <Tag className="w-4 h-4 text-lira-blue" /> },
  { key: 'showEpicBadge', label: 'Epic badge', desc: 'Show parent epic pill at top of card', icon: <Layers className="w-4 h-4 text-lira-blue" /> },
  { key: 'showDueDate', label: 'Due dates & overdue indicators', desc: 'Alert on approaching or past-due dates', icon: <Calendar className="w-4 h-4 text-amber-500" /> },
  { key: 'showAssignee', label: 'Assignee avatar', desc: 'Show user initials avatar on card', icon: <User className="w-4 h-4 text-lira-blue" /> },
  { key: 'showPriority', label: 'Priority badge & chevron', desc: 'Show high / medium / low indicator', icon: <Eye className="w-4 h-4 text-emerald-500" /> },
];

/** Two cards to choose how tightly the board cards are laid out. */
export function DensityChoice({ config, setConfig }: FieldsProps) {
  return (
    <div className="space-y-2">
      <span className="text-xs font-bold text-lira-muted uppercase tracking-wider block">
        Card Layout &amp; Density
      </span>
      <div className="grid grid-cols-2 gap-3">
        {DENSITIES.map(d => (
          <button
            key={d.value}
            type="button"
            onClick={() => setConfig(prev => ({ ...prev, density: d.value }))}
            className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
              config.density === d.value
                ? 'border-lira-blue bg-lira-blue-light/50 ring-1 ring-lira-blue'
                : 'border-lira-border hover:bg-gray-50'
            }`}
          >
            <div className="text-sm font-semibold text-lira-text">{d.label}</div>
            <div className="text-2xs text-lira-muted mt-0.5">{d.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A tick box per detail the cards can show. */
export function BadgeToggles({ config, setConfig }: FieldsProps) {
  return (
    <div className="space-y-2">
      <span className="text-xs font-bold text-lira-muted uppercase tracking-wider block">
        Card Badges &amp; Details
      </span>
      <div className="divide-y divide-lira-border border border-lira-border rounded-xl overflow-hidden bg-gray-50/50">
        {BADGES.map(item => (
          <label
            key={item.key}
            className="flex items-center justify-between p-3 hover:bg-white cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-3">
              {item.icon}
              <div>
                <div className="text-xs font-semibold text-lira-text">{item.label}</div>
                <div className="text-2xs text-lira-muted">{item.desc}</div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={config[item.key]}
              onChange={() => setConfig(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
              className="w-4 h-4 text-lira-blue rounded border-gray-300 pointer-events-none"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
