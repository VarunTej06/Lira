import { safeHttpUrl } from '../../../utils/safeUrl';
import { GitBranch, Plus, ExternalLink, Server, X } from 'lucide-react';
import { Button } from '../../common/Button';
import type { DetailCtx } from './detailContext';

export function RepoUrlField({ repoUrl, setRepoUrl }: Pick<DetailCtx, 'repoUrl' | 'setRepoUrl'>) {
  return (
    <div>
      <label htmlFor="technical-tab-repo-url" className="block text-xs font-semibold text-lira-muted uppercase tracking-wider mb-2">
        Source Code Repository Link (Repo URL)
      </label>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <GitBranch className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            id="technical-tab-repo-url"
            type="url"
            value={repoUrl}
            onChange={e => setRepoUrl(e.target.value)}
            placeholder="https://github.com/organization/project-repository"
            className="w-full pl-9 pr-3 py-2 text-sm border border-lira-border rounded-lg focus:outline-none focus:border-lira-blue transition-all"
          />
        </div>
        {safeHttpUrl(repoUrl) && (
          <a
            href={safeHttpUrl(repoUrl)}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-lira-text text-sm rounded-lg flex items-center gap-1 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Visit</span>
          </a>
        )}
      </div>
      <p className="text-2xs text-lira-muted mt-1">
        Direct VCS endpoint for branch associations, commit tracking, and PR automation.
      </p>
    </div>
  );
}

export function EnvironmentsField({ environments, newEnvInput, setNewEnvInput, handleAddEnv, handleRemoveEnv }: Pick<DetailCtx, 'environments' | 'newEnvInput' | 'setNewEnvInput' | 'handleAddEnv' | 'handleRemoveEnv'>) {
  return (
    <div>
      <span className="block text-xs font-semibold text-lira-muted uppercase tracking-wider mb-2">
        Environments (Tags)
      </span>
      <div className="flex flex-wrap gap-2 mb-3">
        {environments.map(env => (
          <div
            key={env}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-lira-blue-light text-lira-blue border border-lira-border rounded-lg text-xs font-semibold"
          >
            <Server className="w-3.5 h-3.5" />
            <span>{env}</span>
            <button aria-label={`Remove ${env}`}
              type="button"
              onClick={() => handleRemoveEnv(env)}
              className="hover:text-red-500 transition-colors ml-1 cursor-pointer"
              title={`Remove ${env}`}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>

      {/* Add environment tag input */}
      <div className="flex items-center gap-2 max-w-sm">
        <input
          type="text"
          value={newEnvInput}
          onChange={e => setNewEnvInput(e.target.value)}
          placeholder="Add environment tag (e.g. QA, UAT)..."
          className="flex-1 px-3 py-1.5 text-xs border border-lira-border rounded-lg focus:outline-none focus:border-lira-blue"
        />
        <Button
          type="button"
          size="xs"
          variant="secondary"
          onClick={handleAddEnv}
          icon={<Plus className="w-3.5 h-3.5" />}
        >
          Add
        </Button>
      </div>
    </div>
  );
}
