import type React from 'react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import type { Space } from '../../types/space';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';
import { useCreateSpaceForm } from './useCreateSpaceForm';
import { CreateSpaceFields, SpacePreview } from './CreateSpaceFields';

interface CreateSpaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (id: number) => void;
  editingSpace?: Space | null;
  onUpdated?: (space: Space) => void;
}

export const CreateSpaceModal: React.FC<CreateSpaceModalProps> = (props) => {
  const { isOpen, onClose, editingSpace } = props;
  const focusRef = useFocusOnMount<HTMLInputElement>();
  const form = useCreateSpaceForm(props);
  const { name, key, icon, description, loading, error } = form;

  const modalTitle = editingSpace ? 'Space Settings & Edit' : 'Create Space';
  const submitLabel = editingSpace ? 'Save Changes' : 'Create Space';

  return (
    <Modal isOpen={isOpen} onClose={() => { form.resetForm(); onClose(); }} title={modalTitle} size="md">
      <form onSubmit={form.handleSubmit} className="p-6 space-y-5">
        <CreateSpaceFields
          name={name} spaceKey={key} icon={icon} description={description} nameRef={focusRef}
          onNameChange={form.handleNameChange} setKey={form.setKey} setIcon={form.setIcon} setDescription={form.setDescription}
        />

        {error && <p className="text-xs text-red-500">{error}</p>}

        <SpacePreview icon={icon} name={name} spaceKey={key} />

        <div className="flex justify-end gap-3 pt-2 border-t border-lira-border">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={loading}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
};
