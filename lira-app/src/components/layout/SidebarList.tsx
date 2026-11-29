import type { SidebarItemDef } from './sidebarItemDefs';
import { SidebarRow } from './SidebarRow';
import type { SidebarDraft, SidebarSection } from './useSidebarDraft';

/** One list of reorderable, toggleable rows (used for both blocks). */
export function SidebarList({ section, order, defs, draft }: { section: SidebarSection; order: string[]; defs: Record<string, SidebarItemDef>; draft: SidebarDraft }) {
  const { visibility, draggedKey, openMenuKey, setDraggedKey, setOpenMenuKey, toggleVisibility, moveItem } = draft;
  const first = section === 'nav' ? 1 : 0; // For you is fixed at index 0 in the nav block
  return (
    <ul className="space-y-1">
      {order.map((key, idx) => {
        const item = defs[key];
        if (!item) return null;
        return (
          <SidebarRow
            key={key}
            item={item}
            isVisible={visibility[key] !== false}
            isDragged={draggedKey === key}
            menuOpen={openMenuKey === key}
            canUp={idx > first}
            canDown={idx < order.length - 1}
            onDragOver={(e) => {
              e.preventDefault();
              if (draggedKey && draggedKey !== key && !item.locked) {
                const fromIdx = order.indexOf(draggedKey);
                if (fromIdx >= first && idx >= first) moveItem(section, fromIdx, idx);
              }
            }}
            onDragStart={() => setDraggedKey(key)}
            onDragEnd={() => setDraggedKey(null)}
            onToggle={() => toggleVisibility(key)}
            onToggleMenu={() => setOpenMenuKey(openMenuKey === key ? null : key)}
            onMoveUp={() => moveItem(section, idx, idx - 1)}
            onMoveDown={() => moveItem(section, idx, idx + 1)}
            onMoveTop={() => moveItem(section, idx, first)}
            onMoveBottom={() => moveItem(section, idx, order.length - 1)}
            onToggleFromMenu={() => { toggleVisibility(key); setOpenMenuKey(null); }}
          />
        );
      })}
    </ul>
  );
}
