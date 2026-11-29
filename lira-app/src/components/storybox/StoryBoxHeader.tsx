import { ArrowLeft, Layers, Search, Trash2 } from 'lucide-react';
import type { Space } from '../../types/space';
import { scopeLabel, type StoryBox } from '../../utils/storybox';
import { FIELD } from '../standup/parts';

const BUTTON = 'text-sm px-3 py-1.5 rounded-xl border border-lira-border bg-white text-lira-text hover:bg-gray-50 cursor-pointer';

interface Props {
  box: StoryBox;
  spaces: Space[];
  canManage: boolean;
  /** What is typed in the ticket search. */
  text: string;
  onText: (text: string) => void;
  /** Closes the box, or reopens it when it is closed. */
  onClose: () => void;
  onDelete: () => void;
  onBack: () => void;
}

/** The breadcrumb, the name with its Open or Closed mark, the ticket search and the close and delete buttons. */
export function StoryBoxHeader({ box, spaces, canManage, text, onText, onClose, onDelete, onBack }: Props) {
  const open = box.status === 'open';
  return (
    <>
      <nav aria-label="Where you are" className="flex items-center gap-2 text-sm text-lira-muted">
        <button type="button" onClick={onBack} className="flex items-center gap-1.5 hover:text-lira-text cursor-pointer"><ArrowLeft className="w-4 h-4" /> All story boxes</button>
        <span>/</span><span className="text-lira-text">{box.name}</span>
      </nav>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-lira-text flex items-center gap-2">
            <Layers className="w-5 h-5 text-lira-blue" /> {box.name}
            <span className={`text-3xs font-semibold uppercase tracking-wide px-2 py-0.5 rounded ${open ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{open ? 'Open' : 'Closed'}</span>
          </h1>
          <p className="text-xs text-lira-muted mt-0.5">{scopeLabel(box.scope, spaces)}. Made by {box.createdBy}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative"><Search className="w-3.5 h-3.5 text-lira-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input type="search" aria-label="Search tickets" placeholder="Search tickets" value={text} onChange={e => onText(e.target.value)} className={`${FIELD} !w-48 pl-8`} /></label>
          {canManage && <button type="button" onClick={onClose} className={BUTTON}>{open ? 'Close the box' : 'Reopen'}</button>}
          {canManage && <button type="button" onClick={onDelete} className={`${BUTTON} !text-red-600 flex items-center gap-1.5`}><Trash2 className="w-3.5 h-3.5" />Delete</button>}
        </div>
      </header>
    </>
  );
}
