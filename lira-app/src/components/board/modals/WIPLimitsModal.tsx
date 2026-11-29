import { notifySaved } from '../../common/savedToastStore';
import type React from 'react';
import { useState } from 'react';
import { Modal } from '../../common/Modal';
import type { Space } from '../../../types/space';
import { readWipConfig, writeWipConfig, type WipLimitsConfig } from '../../../utils/boardWipConfig';
import { WipLimitFields, WipMasterToggle } from './WipLimitFields';

export const WIPLimitsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  space: Space | undefined;
  onConfigSaved?: (cfg: WipLimitsConfig) => void;
}> = ({ isOpen, onClose, space, onConfigSaved }) => {
  const [config, setConfig] = useState<WipLimitsConfig>(readWipConfig);

  const handleSave = () => {
    writeWipConfig(config);
    onConfigSaved?.(config);
    notifySaved('WIP limits saved');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Work in Progress (WIP) Limits · ${space?.name || 'Workspace'}`} size="md">
      <div className="p-6 space-y-5 text-lira-text">
        <p className="text-xs text-lira-muted leading-relaxed">
          WIP limits restrict the maximum number of items in active workflow columns to prevent bottlenecks and enforce focus. Set 0 for unlimited.
        </p>

        <WipMasterToggle config={config} setConfig={setConfig} />
        <WipLimitFields config={config} setConfig={setConfig} />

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
            Save WIP Limits
          </button>
        </div>
      </div>

    </Modal>
  );
};
