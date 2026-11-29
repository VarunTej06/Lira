import { appStorage } from '../../../utils/appStorage';

export type FormFieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox';

export interface FormField {
  id: string;
  name: string;
  type: FormFieldType;
  required?: boolean;
  options?: string[];
}

export interface IntakeForm {
  id: string;
  spaceId?: number;
  title: string;
  description?: string;
  fields: FormField[];
  createdAt: string;
}

/** The forms saved for this space, or null when nothing usable is saved yet. */
export const savedForms = (key: string): IntakeForm[] | null => {
  try {
    const parsed = JSON.parse(appStorage.get(key) || 'null');
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
};

export const DEFAULT_SAMPLE_FORMS: IntakeForm[] = [
  {
    id: 'sample-bug-form',
    title: 'Customer Bug Report',
    description: 'Standard issue intake for bug triage and repro steps.',
    createdAt: new Date().toISOString(),
    fields: [
      { id: 'f-1', name: 'Issue Title', type: 'text', required: true },
      { id: 'f-2', name: 'Steps to Reproduce', type: 'textarea', required: true },
      { id: 'f-3', name: 'Severity', type: 'select', options: ['Critical', 'Major', 'Minor', 'Cosmetic'], required: true },
      { id: 'f-4', name: 'Browser / Environment', type: 'text', required: false },
      { id: 'f-5', name: 'Expected Behavior', type: 'textarea', required: false },
    ],
  },
  {
    id: 'sample-feature-form',
    title: 'Feature Request Form',
    description: 'Collect user requirements and business justification.',
    createdAt: new Date().toISOString(),
    fields: [
      { id: 'f-10', name: 'Feature Name', type: 'text', required: true },
      { id: 'f-11', name: 'User Story / Value', type: 'textarea', required: true },
      { id: 'f-12', name: 'Target Release Date', type: 'date', required: false },
      { id: 'f-13', name: 'Acceptance Criteria', type: 'textarea', required: false },
    ],
  },
];
