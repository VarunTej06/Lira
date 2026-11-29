import type React from 'react';
import { GripVertical, MoreHorizontal, ChevronUp, ChevronDown, Check, ArrowUp, ArrowDown, Eye, EyeOff } from 'lucide-react';
import type { SidebarItemDef } from './sidebarItemDefs';

interface SidebarRowProps {
  item: SidebarItemDef;
  isVisible: boolean;
  isDragged: boolean;
  menuOpen: boolean;
  canUp: boolean;
  canDown: boolean;
  onDragOver: React.DragEventHandler<HTMLLIElement>;
  onDragStart: () => void;
  onDragEnd: () => void;
  onToggle: () => void;
  onToggleMenu: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onMoveTop: () => void;
  onMoveBottom: () => void;
  onToggleFromMenu: () => void;
}

const menuBtn = 'w-full flex items-center gap-2 px-3 py-1.5 hover:bg-gray-50 text-left disabled:opacity-40 cursor-pointer';
const arrowBtn = 'p-0.2 hover:text-lira-blue disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed';

type ControlsProps = Pick<SidebarRowProps, 'item' | 'canUp' | 'canDown' | 'onDragStart' | 'onDragEnd' | 'onMoveUp' | 'onMoveDown'>;

function ReorderControls({ item, canUp, canDown, onDragStart, onDragEnd, onMoveUp, onMoveDown }: ControlsProps) {
  return (
    <div className="flex items-center gap-0.5 text-gray-400">
      <button type="button" draggable onDragStart={onDragStart} onDragEnd={onDragEnd}
        className="cursor-grab active:cursor-grabbing p-0.5 hover:text-lira-blue" title="Drag to reorder" aria-label={`Drag to reorder ${item.label}`}>
        <GripVertical className="w-3.5 h-3.5" />
      </button>
      <div className="flex flex-col">
        <button aria-label="Move up" type="button" onClick={onMoveUp} disabled={!canUp} className={arrowBtn} title="Move up">
          <ChevronUp className="w-3 h-3" />
        </button>
        <button aria-label="Move down" type="button" onClick={onMoveDown} disabled={!canDown} className={arrowBtn} title="Move down">
          <ChevronDown className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

type MenuProps = Pick<SidebarRowProps, 'isVisible' | 'canUp' | 'canDown' | 'onMoveUp' | 'onMoveDown' | 'onMoveTop' | 'onMoveBottom' | 'onToggleFromMenu'>;

function RowMenu({ isVisible, canUp, canDown, onMoveUp, onMoveDown, onMoveTop, onMoveBottom, onToggleFromMenu }: MenuProps) {
  return (
    <div role="menu" className="absolute right-0 top-full mt-1 w-44 bg-white border border-lira-border rounded-lg py-1 z-50 text-xs text-lira-text animate-scale-in">
      <button type="button" onClick={onMoveUp} disabled={!canUp} className={menuBtn}>
        <ArrowUp className="w-3.5 h-3.5" /> Move up
      </button>
      <button type="button" onClick={onMoveDown} disabled={!canDown} className={menuBtn}>
        <ArrowDown className="w-3.5 h-3.5" /> Move down
      </button>
      <button type="button" onClick={onMoveTop} disabled={!canUp} className={menuBtn}>
        <ArrowUp className="w-3.5 h-3.5" /> Move to top
      </button>
      <button type="button" onClick={onMoveBottom} disabled={!canDown} className={menuBtn}>
        <ArrowDown className="w-3.5 h-3.5" /> Move to bottom
      </button>
      <div className="border-t border-gray-100 my-1" />
      <button type="button" onClick={onToggleFromMenu} className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-gray-50 text-left cursor-pointer">
        {isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        {isVisible ? 'Hide from sidebar' : 'Show in sidebar'}
      </button>
    </div>
  );
}

/** One reorderable, toggleable row of the "Customise your sidebar" dialog. */
export function SidebarRow(p: SidebarRowProps) {
  const { item, isVisible } = p;
  return (
    <li
      onDragOver={p.onDragOver}
      className={`group relative flex items-center justify-between p-2 rounded-lg transition-colors border ${
        isVisible ? 'bg-lira-blue-light/20 border-lira-border hover:bg-lira-blue-light/40' : 'bg-white border-transparent hover:bg-gray-50'
      } ${p.isDragged ? 'opacity-50 ring-2 ring-lira-blue' : ''}`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {item.locked ? (
          <div className="w-5 flex items-center justify-center text-gray-300">
            <Check className="w-3.5 h-3.5 text-gray-400" />
          </div>
        ) : (
          <ReorderControls item={item} canUp={p.canUp} canDown={p.canDown} onDragStart={p.onDragStart} onDragEnd={p.onDragEnd} onMoveUp={p.onMoveUp} onMoveDown={p.onMoveDown} />
        )}

        <input
          type="checkbox"
          checked={isVisible}
          disabled={item.locked}
          onChange={p.onToggle}
          className="w-4 h-4 text-lira-blue rounded border-gray-300 focus:ring-lira-blue cursor-pointer disabled:opacity-50"
        />
        <span className="flex-shrink-0">{item.icon}</span>
        <span className={`text-xs font-medium truncate ${isVisible ? 'text-lira-text' : 'text-lira-muted'}`}>{item.label}</span>
      </div>

      {!item.locked && (
        <div className="relative" data-sidebar-menu={item.key}>
          <button aria-label="More options"
            type="button"
            onClick={p.onToggleMenu}
            className="p-1 rounded text-gray-400 hover:text-lira-text hover:bg-gray-100 transition-colors cursor-pointer"
            title="More options"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {p.menuOpen && <RowMenu {...p} />}
        </div>
      )}
    </li>
  );
}
