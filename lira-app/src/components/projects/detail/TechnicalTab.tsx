import { Check, Save, Code } from 'lucide-react';
import { Button } from '../../common/Button';
import type { DetailCtx } from './detailContext';
import { EnvironmentsField, RepoUrlField } from './TechnicalTabParts';

export function TechnicalTab(ctx: DetailCtx) {
  const { repoUrl, setRepoUrl, description, setDescription, lead, setLead, environments, newEnvInput, setNewEnvInput, techSavedToast, handleAddEnv, handleRemoveEnv, handleSaveTechnicalDetails } = ctx;
  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 max-w-4xl mx-auto w-full">
      <div className="bg-white rounded-xl border border-lira-border p-6 md:p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-lira-border pb-4">
          <div>
            <h2 className="text-lg font-bold text-lira-text flex items-center gap-2">
              <Code className="w-5 h-5 text-lira-blue" />
              Technical Details & Environments
            </h2>
            <p className="text-xs text-lira-muted mt-1">
              Manage Git repositories, architecture scope, engineering leads, and deployment target environments.
            </p>
          </div>
          {techSavedToast && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg animate-fade-in font-medium">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>✓ Saved</span>
            </div>
          )}
        </div>

        <form onSubmit={handleSaveTechnicalDetails} className="space-y-6">
          <RepoUrlField repoUrl={repoUrl} setRepoUrl={setRepoUrl} />

          {/* Description */}
          <div>
            <label htmlFor="technical-tab-description-architectural-scope" className="block text-xs font-semibold text-lira-muted uppercase tracking-wider mb-2">
              Description & Architectural Scope
            </label>
            <textarea id="technical-tab-description-architectural-scope"
              rows={4}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Provide technical overview, architecture constraints, API contracts, or sprint scope..."
              className="w-full text-sm border border-lira-border rounded-lg p-3 focus:outline-none focus:border-lira-blue resize-none transition-all"
            />
          </div>

          {/* Lead */}
          <div>
            <label htmlFor="technical-tab-technical-lead-owner" className="block text-xs font-semibold text-lira-muted uppercase tracking-wider mb-2">
              Technical Lead / Owner
            </label>
            <input id="technical-tab-technical-lead-owner"
              type="text"
              value={lead}
              onChange={e => setLead(e.target.value)}
              className="w-full text-sm border border-lira-border rounded-lg px-3 py-2 focus:outline-none focus:border-lira-blue"
            />
          </div>

          <EnvironmentsField environments={environments} newEnvInput={newEnvInput} setNewEnvInput={setNewEnvInput} handleAddEnv={handleAddEnv} handleRemoveEnv={handleRemoveEnv} />

          {/* Save button */}
          <div className="pt-4 border-t border-lira-border flex justify-end">
            <Button
              type="submit"
              variant="primary"
              icon={<Save className="w-4 h-4" />}
            >
              Save Technical Details
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
