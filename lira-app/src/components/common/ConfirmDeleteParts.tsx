import { Trash2, X, Loader2 } from 'lucide-react';

interface ContentProps {
  issueKey: string;
  issueTitle?: string;
  childCount: number;
  isEpic: boolean;
  isDeleting: boolean;
  onClose: () => void;
}

/** The title row, the ticket, the warning for a ticket with children or an epic, and the "cannot be undone" line. */
export function ConfirmDeleteContent({ issueKey, issueTitle, childCount, isEpic, isDeleting, onClose }: ContentProps) {
  return (
    <div className="flex-1 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h3
          id="confirm-delete-title"
          className="text-base font-semibold text-lira-text leading-6"
        >
          Delete {issueKey}?
        </h3>
        <button
          type="button"
          disabled={isDeleting}
          onClick={onClose}
          className="text-lira-muted hover:text-lira-text rounded-md p-1 hover:bg-gray-100 transition-colors disabled:opacity-50"
          aria-label="Close dialog"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {issueTitle && (
        <p className="mt-1.5 text-xs text-lira-muted truncate font-medium bg-gray-50 px-2 py-1 rounded border border-gray-100">
          <span className="font-mono text-lira-text font-semibold mr-1.5">{issueKey}:</span>
          {issueTitle}
        </p>
      )}

      <p className="mt-3 text-sm text-lira-text leading-relaxed">
        You are about to permanently delete this issue and all its activity, attachments, and subtasks.
      </p>

      {/* Warning for Epics or issues with child issues */}
      {(childCount > 0 || isEpic) && (
        <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 space-y-1">
          <div className="font-semibold flex items-center gap-1.5 text-red-900">
            <Trash2 className="w-3.5 h-3.5 text-red-600" />
            Permanent hierarchy deletion
          </div>
          <p>
            {childCount > 0
              ? `This issue currently contains ${childCount} child issue${childCount > 1 ? 's' : ''}. Deleting it will also delete all of its child issues.`
              : 'Deleting this Epic will also remove all connected child issues.'}
          </p>
        </div>
      )}

      <p className="mt-2 text-xs text-lira-muted">
        This action <span className="font-semibold text-red-600">cannot be undone</span>.
      </p>
    </div>
  );
}

/** Cancel and Delete; both lock while the delete runs. */
export function ConfirmDeleteFooter({ isDeleting, onClose, onDelete }: { isDeleting: boolean; onClose: () => void; onDelete: () => void }) {
  return (
    <div className="px-6 py-3.5 bg-gray-50 border-t border-lira-border flex items-center justify-end gap-2.5">
      <button
        type="button"
        disabled={isDeleting}
        onClick={onClose}
        className="px-4 py-2 text-sm font-medium text-lira-text bg-white border border-lira-border hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
      >
        Cancel
      </button>
      <button
        type="button"
        disabled={isDeleting}
        onClick={onDelete}
        className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 active:bg-red-800 rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {isDeleting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Deleting...</span>
          </>
        ) : (
          <>
            <Trash2 className="w-4 h-4" />
            <span>Delete</span>
          </>
        )}
      </button>
    </div>
  );
}
