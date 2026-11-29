import { Plus, Trash2, Workflow, Sliders } from 'lucide-react';
import { Button } from '../../common/Button';
import type { DetailCtx } from './detailContext';
import { useFocusOnMount } from '../../../hooks/useFocusOnMount';

export function WorkflowStatesCard({ workflowStates, handleRenameState }: Pick<DetailCtx, 'workflowStates' | 'handleRenameState'>) {
  return (
    <div className="bg-white rounded-xl border border-lira-border p-6 space-y-4">
      <div className="flex items-center gap-2.5 border-b border-lira-border pb-3">
        <Workflow className="w-5 h-5 text-lira-blue" />
        <div>
          <h3 className="text-sm font-bold text-lira-text">Workflow States</h3>
          <p className="text-xs text-lira-muted mt-0.5">
            Customize the display labels for each issue lifecycle transition state.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {workflowStates.map(state => (
          <div key={state.id} className="p-3.5 bg-gray-50/70 border border-lira-border rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${state.color}`} />
                <span className="font-mono text-xs font-semibold text-lira-muted uppercase">{state.key}</span>
              </div>
              <span className="text-3xs font-semibold bg-gray-200 text-gray-700 px-2 py-0.5 rounded">
                Category: {state.category}
              </span>
            </div>
            <div>
              <label htmlFor="settings-tab-state-display-label" className="block text-2xs font-medium text-lira-muted mb-1">State Display Label</label>
              <input id="settings-tab-state-display-label"
                type="text"
                value={state.label}
                onChange={e => handleRenameState(state.id, e.target.value)}
                className="w-full text-xs font-semibold bg-white border border-lira-border rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-lira-blue"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CustomFieldsCard({ customFields, setShowAddFieldModal, handleRemoveCustomField }: Pick<DetailCtx, 'customFields' | 'setShowAddFieldModal' | 'handleRemoveCustomField'>) {
  return (
    <div className="bg-white rounded-xl border border-lira-border p-6 space-y-4">
      <div className="flex items-center justify-between border-b border-lira-border pb-3">
        <div className="flex items-center gap-2.5">
          <Sliders className="w-5 h-5 text-lira-blue" />
          <div>
            <h3 className="text-sm font-bold text-lira-text">Custom Fields</h3>
            <p className="text-xs text-lira-muted mt-0.5">
              Configured attribute schema for issue tracking and analytics.
            </p>
          </div>
        </div>

        <Button
          size="xs"
          variant="outline"
          onClick={() => setShowAddFieldModal(true)}
          icon={<Plus className="w-3.5 h-3.5" />}
        >
          Add Custom Field
        </Button>
      </div>

      <div className="divide-y divide-gray-100 border border-lira-border rounded-xl overflow-hidden">
        {customFields.map(f => (
          <div key={f.id} className="flex items-center justify-between p-3.5 hover:bg-gray-50 transition-colors">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-lira-text">{f.name}</span>
                <span className="text-3xs font-mono bg-lira-blue-light text-lira-blue px-2 py-0.5 rounded border border-lira-border">
                  {f.type}
                </span>
              </div>
              <p className="text-2xs text-lira-muted mt-0.5">{f.description}</p>
            </div>

            <button aria-label={`Remove custom field ${f.name}`}
              type="button"
              onClick={() => handleRemoveCustomField(f.id)}
              className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
              title="Remove custom field"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DangerZone({ project, space, handleDeleteProject }: Pick<DetailCtx, 'project' | 'space' | 'handleDeleteProject'>) {
  return (
    <div className="bg-white rounded-xl border border-red-200 p-6 space-y-3">
      <h3 className="text-sm font-bold text-red-600 flex items-center gap-2">
        <Trash2 className="w-4 h-4" />
        Danger Zone
      </h3>
      <p className="text-xs text-lira-muted">
        Deleting this project unlinks it from the project directory. The underlying Space ({space?.name || project.key}) and its tickets will remain safely preserved in the database.
      </p>
      <button
        type="button"
        onClick={handleDeleteProject}
        className="px-4 py-2 bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
      >
        Delete Project
      </button>
    </div>
  );
}

export function AddFieldModal({ newFieldName, setNewFieldName, newFieldType, setNewFieldType, newFieldDesc, setNewFieldDesc, handleAddCustomField, setShowAddFieldModal }: Pick<DetailCtx, 'newFieldName' | 'setNewFieldName' | 'newFieldType' | 'setNewFieldType' | 'newFieldDesc' | 'setNewFieldDesc' | 'handleAddCustomField' | 'setShowAddFieldModal'>) {
  const focusRef = useFocusOnMount<HTMLInputElement>();
  return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 animate-fade-in">
        <div className="bg-white rounded-xl w-full max-w-md p-6 space-y-4">
          <h3 className="text-base font-bold text-lira-text">Add Custom Field to Project</h3>
          <form onSubmit={handleAddCustomField} className="space-y-4">
            <div>
              <label htmlFor="settings-tab-field-name" className="block text-xs font-semibold text-lira-muted uppercase tracking-wider mb-1">
                Field Name
              </label>
              <input id="settings-tab-field-name"
                type="text"
                required
                ref={focusRef}
                value={newFieldName}
                onChange={e => setNewFieldName(e.target.value)}
                placeholder="e.g. Story Points, Release Version"
                className="w-full text-sm border border-lira-border rounded-lg px-3 py-2 focus:outline-none focus:border-lira-blue"
              />
            </div>

            <div>
              <label htmlFor="settings-tab-field-type" className="block text-xs font-semibold text-lira-muted uppercase tracking-wider mb-1">
                Field Type
              </label>
              <select id="settings-tab-field-type"
                value={newFieldType}
                onChange={e => setNewFieldType(e.target.value)}
                className="w-full text-sm border border-lira-border rounded-lg px-3 py-2 bg-white focus:outline-none focus:border-lira-blue"
              >
                <option value="Text">Single-line Text</option>
                <option value="Number">Numeric Value</option>
                <option value="Date">Date Picker</option>
                <option value="Select">Dropdown Select</option>
                <option value="User">User Picker</option>
                <option value="URL">Web URL / Hyperlink</option>
              </select>
            </div>

            <div>
              <label htmlFor="settings-tab-description" className="block text-xs font-semibold text-lira-muted uppercase tracking-wider mb-1">
                Description
              </label>
              <input id="settings-tab-description"
                type="text"
                value={newFieldDesc}
                onChange={e => setNewFieldDesc(e.target.value)}
                placeholder="Brief description of field usage"
                className="w-full text-sm border border-lira-border rounded-lg px-3 py-2 focus:outline-none focus:border-lira-blue"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-lira-border">
              <Button type="button" variant="ghost" onClick={() => setShowAddFieldModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Add Field
              </Button>
            </div>
          </form>
        </div>
      </div>
  );
}
