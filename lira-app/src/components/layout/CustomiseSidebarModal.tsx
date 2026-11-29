import type React from 'react';
import { RotateCcw } from 'lucide-react';
import { Modal } from '../common/Modal';
import { SidebarList } from './SidebarList';
import { NAV_ITEMS, SECTION_ITEMS } from './sidebarItemDefs';
import type { SidebarConfig } from './sidebarConfig';
import { useSidebarDraft } from './useSidebarDraft';

interface CustomiseSidebarModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave?: (config: SidebarConfig) => void;
}

export const CustomiseSidebarModal: React.FC<CustomiseSidebarModalProps> = ({ isOpen, onClose, onSave }) => {
  const draft = useSidebarDraft(isOpen, onClose, onSave);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Customise your sidebar" size="md">
      <div className="p-6 space-y-5 text-lira-text max-h-[82vh] overflow-y-auto">
        <p className="text-xs text-lira-muted leading-relaxed">
          Selected items will always be visible in the sidebar. Drag items, or use the arrows, to change their order.
          <br />
          The changes you make here only affect you and not anyone else on your site.
        </p>

        {/* 1. Navigation */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold text-lira-text">Navigation</h3>
            <span className="text-2xs text-lira-muted">Reorder &amp; toggle visibility</span>
          </div>
          <p className="text-xs text-lira-muted mb-3">Pages shown at the top of the sidebar.</p>
          {<SidebarList section="nav" order={draft.navOrder} defs={NAV_ITEMS} draft={draft} />}
        </div>

        {/* 2. Sections */}
        <div className="border-t border-lira-border pt-4">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold text-lira-text">Sections</h3>
            <span className="text-2xs text-lira-muted">Reorder &amp; toggle visibility</span>
          </div>
          <p className="text-xs text-lira-muted mb-3">Expandable lists below the navigation.</p>
          {<SidebarList section="sections" order={draft.sectionOrder} defs={SECTION_ITEMS} draft={draft} />}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-lira-border pt-4">
          <button type="button" onClick={draft.handleResetDefaults} className="flex items-center gap-1.5 text-xs text-lira-muted hover:text-lira-text font-medium px-2 py-1.5 rounded hover:bg-gray-100 transition-colors cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to default
          </button>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-lira-muted hover:text-lira-text rounded-lg hover:bg-gray-100 transition-colors cursor-pointer">
              Cancel
            </button>
            <button type="button" onClick={draft.handleSave} className="px-4 py-2 text-sm font-semibold bg-lira-blue text-lira-on-blue rounded-lg hover:bg-lira-blue-hover transition-colors cursor-pointer">
              Save changes
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
