import { notifySaved } from '../../common/savedToastStore';
import type React from 'react';
import { useState } from 'react';
import { Modal } from '../../common/Modal';
import type { Space } from '../../../types/space';
import { readBoardSettings, writeBoardSettings, type BoardSettingsConfig } from '../../../utils/boardSettings';
import { BadgeToggles, DensityChoice } from './BoardSettingsFields';

export const BoardSettingsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  space: Space | undefined;
}> = ({ isOpen, onClose, space }) => {
  const storageKey = `lira_board_settings_${space?.id ?? 'global'}`;
  const [config, setConfig] = useState<BoardSettingsConfig>(() => readBoardSettings(storageKey));

  const handleSave = () => {
    writeBoardSettings(storageKey, config);
    notifySaved('Board settings saved');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Board Settings · ${space?.name || 'Workspace'}`} size="md">
      <div className="p-6 space-y-5 text-lira-text">
        <p className="text-xs text-lira-muted leading-relaxed">
          Customize card density, badge visibility, and estimation metrics for this board.
        </p>

        <DensityChoice config={config} setConfig={setConfig} />
        <BadgeToggles config={config} setConfig={setConfig} />

        <div className="flex justify-end gap-2 border-t border-lira-border pt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-lira-muted hover:text-lira-text rounded-lg hover:bg-gray-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 text-sm font-semibold bg-lira-blue text-lira-on-blue rounded-lg hover:bg-lira-blue-hover cursor-pointer"
          >
            Save Changes
          </button>
        </div>
      </div>

    </Modal>
  );
};
