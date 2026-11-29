import type React from 'react';
import { useState, useEffect, useRef, useMemo } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Issue } from '../../../types/issue';
import type { Space } from '../../../types/space';
import { useClickOutside, useHoverMenu, canHoverDevice } from './shared';
import { YourWorkPanel } from './YourWorkPanel';
import { spacesById } from '../../../utils/navSearch';
import { yourWorkLists, type YourWorkTab } from '../../../utils/navYourWork';

export const YourWorkDropdown: React.FC<{
  issues: Issue[];
  spaces: Space[];
  onSelectIssue?: (issue: Issue) => void;
}> = ({ issues, spaces, onSelectIssue }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<YourWorkTab>('worked');
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  const hover = useHoverMenu(setOpen);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  const spaceMap = useMemo(() => spacesById(spaces), [spaces]);
  const lists = useMemo(() => yourWorkLists(issues), [issues]);

  return (
    <div ref={ref} className="relative" {...hover}>
      <button type="button"
        onClick={() => setOpen(v => (canHoverDevice() ? true : !v))}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-ui font-medium whitespace-nowrap transition-colors duration-100 cursor-pointer ${
          open ? 'bg-white/15 text-white' : 'text-white/80 hover:text-white hover:bg-white/10'
        }`}
      >
        Your work <ChevronDown className={`w-3 h-3 opacity-60 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && <YourWorkPanel tab={tab} setTab={setTab} items={lists[tab]} spaceMap={spaceMap} onPick={issue => { onSelectIssue?.(issue); setOpen(false); }} />}
    </div>
  );
};
