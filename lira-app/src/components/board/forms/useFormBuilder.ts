import { useState } from 'react';
import type { FormField, FormFieldType } from './formsData';

/** The form being built: its title, description and fields, and the inputs for the next field to add. */
export function useFormBuilder() {
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [fields, setFields] = useState<FormField[]>([]);
  const [fieldName, setFieldName] = useState('');
  const [fieldType, setFieldType] = useState<FormFieldType>('text');
  const [fieldRequired, setFieldRequired] = useState(false);
  const [fieldOptions, setFieldOptions] = useState('');
  const [builderError, setBuilderError] = useState<string | null>(null);

  const handleAddField = () => {
    if (!fieldName.trim()) {
      setBuilderError('Field name cannot be empty.');
      return;
    }
    setBuilderError(null);

    const newField: FormField = {
      id: `field-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: fieldName.trim(),
      type: fieldType,
      required: fieldRequired,
      options: fieldType === 'select'
        ? fieldOptions.split(',').map(s => s.trim()).filter(Boolean)
        : undefined,
    };

    setFields(prev => [...prev, newField]);
    setFieldName('');
    setFieldType('text');
    setFieldRequired(false);
    setFieldOptions('');
  };

  const handleRemoveField = (id: string) => {
    setFields(prev => prev.filter(f => f.id !== id));
  };

  const resetBuilder = () => {
    setFormTitle('');
    setFormDesc('');
    setFields([]);
    setBuilderError(null);
  };

  return {
    formTitle, setFormTitle, formDesc, setFormDesc, fields, setFields, fieldName, setFieldName, fieldType, setFieldType,
    fieldRequired, setFieldRequired, fieldOptions, setFieldOptions, builderError, setBuilderError,
    handleAddField, handleRemoveField, resetBuilder,
  };
}
