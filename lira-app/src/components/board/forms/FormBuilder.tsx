import { Plus, Trash2, ListPlus, AlertCircle } from 'lucide-react';
import { Button } from '../../common/Button';
import type { FormFieldType } from './formsData';
import type { FormsState } from './useFormsState';

const FIELD_TYPES: [FormFieldType, string][] = [
  ['text', 'Single-line Text'], ['textarea', 'Multi-line Paragraph'], ['number', 'Number'],
  ['date', 'Date Picker'], ['select', 'Dropdown Select'], ['checkbox', 'Checkbox'],
];

function FormDetailsBox({ formTitle, setFormTitle, formDesc, setFormDesc }: FormsState) {
  return (
    <div className="space-y-3 bg-gray-50/70 p-4 rounded-xl border border-lira-border">
      <h4 className="text-xs font-bold uppercase tracking-wider text-lira-muted">Form Details</h4>
      <div className="space-y-2">
        <div>
          <label htmlFor="form-builder-form-title" className="block text-xs font-semibold text-lira-text mb-1">
            Form Title <span className="text-red-500">*</span>
          </label>
          <input id="form-builder-form-title"
            type="text"
            placeholder="e.g. User Feedback & Suggestions"
            value={formTitle}
            onChange={e => setFormTitle(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-lira-border rounded-lg bg-white focus:outline-none focus:border-lira-blue"
          />
        </div>
        <div>
          <label htmlFor="form-builder-description-optional" className="block text-xs font-semibold text-lira-text mb-1">
            Description (optional)
          </label>
          <input id="form-builder-description-optional"
            type="text"
            placeholder="Instructions for submitter..."
            value={formDesc}
            onChange={e => setFormDesc(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-lira-border rounded-lg bg-white focus:outline-none focus:border-lira-blue"
          />
        </div>
      </div>
    </div>
  );
}

function AddFieldBox({ fieldName, setFieldName, fieldType, setFieldType, fieldRequired, setFieldRequired, fieldOptions, setFieldOptions, handleAddField }: FormsState) {
  return (
    <div className="space-y-3 bg-lira-blue-light/40 p-4 rounded-xl border border-lira-border">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-lira-blue flex items-center gap-1.5">
          <ListPlus className="w-4 h-4" /> Add Field
        </h4>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div className="sm:col-span-6 space-y-1">
          <label htmlFor="form-builder-field-name" className="block text-2xs font-semibold text-lira-text">Field Name</label>
          <input id="form-builder-field-name"
            type="text"
            placeholder="e.g. Account Number, Error Log"
            value={fieldName}
            onChange={e => setFieldName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddField(); } }}
            className="w-full px-3 py-1.5 text-xs border border-lira-border rounded-lg bg-white focus:outline-none focus:border-lira-blue"
          />
        </div>

        <div className="sm:col-span-4 space-y-1">
          <label htmlFor="form-builder-field-type" className="block text-2xs font-semibold text-lira-text">Field Type</label>
          <select id="form-builder-field-type"
            value={fieldType}
            onChange={e => setFieldType(e.target.value as FormFieldType)}
            className="w-full px-2.5 py-1.5 text-xs border border-lira-border rounded-lg bg-white focus:outline-none focus:border-lira-blue"
          >
            {FIELD_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>

        <div className="sm:col-span-2 flex items-center">
          <button
            type="button"
            onClick={handleAddField}
            className="w-full py-1.5 px-3 bg-lira-blue text-lira-on-blue rounded-lg text-xs font-semibold hover:bg-lira-blue-hover transition-colors cursor-pointer flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Field
          </button>
        </div>
      </div>

      {fieldType === 'select' && (
        <div className="space-y-1 pt-1">
          <label htmlFor="form-builder-options-comma-separated" className="block text-2xs font-semibold text-lira-text">
            Options (comma separated)
          </label>
          <input id="form-builder-options-comma-separated"
            type="text"
            placeholder="Option A, Option B, Option C"
            value={fieldOptions}
            onChange={e => setFieldOptions(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-lira-border rounded-lg bg-white"
          />
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <label className="flex items-center gap-1.5 text-xs text-lira-text cursor-pointer">
          <input
            type="checkbox"
            checked={fieldRequired}
            onChange={e => setFieldRequired(e.target.checked)}
            className="rounded border-gray-300 text-lira-blue"
          />
          Required field
        </label>
      </div>
    </div>
  );
}

function FieldsListBox({ fields, handleRemoveField }: FormsState) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-lira-muted">
          Form Schema Fields ({fields.length})
        </h4>
        {fields.length > 0 && (
          <span className="text-2xs text-lira-muted">Fields will appear in this order</span>
        )}
      </div>

      {fields.length === 0 ? (
        <div className="text-center py-6 border border-dashed border-lira-border rounded-xl text-xs text-lira-muted">
          No fields added yet. Use the tool above to add intake form fields.
        </div>
      ) : (
        <div className="space-y-2">
          {fields.map((f, i) => (
            <div
              key={f.id}
              className="flex items-center justify-between p-2.5 bg-gray-50 border border-lira-border rounded-lg text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-white border border-lira-border flex items-center justify-center font-bold text-3xs text-lira-muted">
                  {i + 1}
                </span>
                <div>
                  <span className="font-semibold text-lira-text">{f.name}</span>
                  <span className="ml-2 text-3xs uppercase font-mono px-1.5 py-0.5 bg-gray-200/70 rounded text-lira-muted">
                    {f.type}
                  </span>
                  {f.required && (
                    <span className="ml-1.5 text-3xs text-red-600 font-bold">Required</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleRemoveField(f.id)}
                className="p-1 text-lira-muted hover:text-red-600 transition-colors cursor-pointer"
                title="Remove field"
                aria-label="Remove field"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FormFooter({ setActiveTab, setFields }: FormsState) {
  return (
    <div className="flex justify-end gap-2 pt-4 border-t border-lira-border">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => { setActiveTab('list'); setFields([]); }}
      >
        Cancel
      </Button>
      <Button
        type="submit"
        variant="primary"
        size="sm"
        className="flex items-center gap-1.5"
      >
        Save Form
      </Button>
    </div>
  );
}

/** Build a new form. */
export function FormBuilder(s: FormsState) {
  return (
    <form onSubmit={s.handleSaveForm} className="space-y-5">
              {s.builderError && (
                <div className="p-2.5 bg-red-50 text-red-700 text-xs rounded-lg border border-red-200 flex items-center gap-2 font-medium">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {s.builderError}
                </div>
              )}

      <FormDetailsBox {...s} />
      <AddFieldBox {...s} />
      <FieldsListBox {...s} />
      <FormFooter {...s} />
    </form>
  );
}
