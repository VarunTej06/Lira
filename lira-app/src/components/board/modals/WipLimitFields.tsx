import type { Dispatch, SetStateAction } from 'react';
import type { WipLimitsConfig } from '../../../utils/boardWipConfig';

interface FieldsProps {
  config: WipLimitsConfig;
  setConfig: Dispatch<SetStateAction<WipLimitsConfig>>;
}

const COLUMN_FIELDS = [
  { key: 'todo', label: 'To Do Limit', desc: 'Ready for dev queue' },
  { key: 'inprogress', label: 'In Progress Limit', desc: 'Active execution cap' },
  { key: 'backlog', label: 'Backlog Limit (0 = ∞)', desc: 'Ideation pool' },
  { key: 'done', label: 'Done Limit (0 = ∞)', desc: 'Completed deliverables' },
] as const;

/** The on / off switch for enforcing the limits. */
export function WipMasterToggle({ config, setConfig }: FieldsProps) {
  return (
    <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-lira-border">
      <div>
        <h4 className="text-sm font-bold text-lira-text">Enforce Column WIP Limits</h4>
        <p className="text-xs text-lira-muted">Visual warning indicators when a column exceeds its capacity</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={config.enabled}
        aria-label="Highlight columns over their limit"
        onClick={() => setConfig(prev => ({ ...prev, enabled: !prev.enabled }))}
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
          config.enabled ? 'bg-lira-blue' : 'bg-gray-300'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            config.enabled ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

/** One number box per column. */
export function WipLimitFields({ config, setConfig }: FieldsProps) {
  return (
    <div className="space-y-3">
      <span className="text-xs font-bold text-lira-muted uppercase tracking-wider block">
        Column Capacity Maximums
      </span>

      <div className="grid grid-cols-2 gap-3">
        {COLUMN_FIELDS.map(col => (
          <div key={col.key} className="p-3 bg-white border border-lira-border rounded-xl space-y-1">
            <div className="text-xs font-semibold text-lira-text">{col.label}</div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                max="99"
                value={config.limits[col.key]}
                onChange={e => {
                  const val = parseInt(e.target.value, 10) || 0;
                  setConfig(prev => ({ ...prev, limits: { ...prev.limits, [col.key]: val } }));
                }}
                className="w-20 px-2 py-1 text-sm border border-lira-border rounded font-bold text-center bg-gray-50 focus:bg-white focus:border-lira-blue"
              />
              <span className="text-2xs text-lira-muted">{col.desc}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
