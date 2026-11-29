import { Check, Save } from 'lucide-react';
import { Button } from '../../common/Button';
import type { DetailCtx } from './detailContext';
import { AddFieldModal, CustomFieldsCard, DangerZone, WorkflowStatesCard } from './SettingsTabParts';

export function SettingsTab(ctx: DetailCtx) {
  const { project, space, workflowStates, customFields, settingsSavedToast, showAddFieldModal, setShowAddFieldModal, handleRenameState, handleRemoveCustomField, handleSaveSettings, handleDeleteProject } = ctx;
  return (
    <>
      <div className="flex-1 overflow-y-auto p-6 md:p-8 max-w-4xl mx-auto w-full space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-lira-text">Project Settings</h2>
              <p className="text-xs text-lira-muted mt-0.5">Configure workflow states, custom fields, and administrative schema.</p>
            </div>
            {settingsSavedToast && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg animate-fade-in font-medium">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>✓ Saved</span>
              </div>
            )}
          </div>

        <WorkflowStatesCard workflowStates={workflowStates} handleRenameState={handleRenameState} />

        <CustomFieldsCard customFields={customFields} setShowAddFieldModal={setShowAddFieldModal} handleRemoveCustomField={handleRemoveCustomField} />

          {/* Save Settings Button */}
          <div className="flex justify-end">
            <Button
              variant="primary"
              onClick={handleSaveSettings}
              icon={<Save className="w-4 h-4" />}
            >
              Save Project Settings
            </Button>
          </div>

        <DangerZone project={project} space={space} handleDeleteProject={handleDeleteProject} />
      </div>

      {showAddFieldModal && <AddFieldModal {...ctx} />}
    </>
  );
}
