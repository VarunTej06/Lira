import { useState } from 'react';
import { useBackupState } from './useBackupState';
import { useAppearanceDraft } from './useAppearanceDraft';
import { useProfileDraft } from './useProfileDraft';
import { usePrefsDrafts } from './usePrefsDrafts';
import { useResetWhen } from '../../../hooks/useResetWhen';

export type SettingsSection = 'appearance' | 'backup' | 'profile' | 'general' | 'notifications' | 'devices' | 'people';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSection?: SettingsSection;
  onToast?: (message: string, type?: 'success' | 'error') => void;
}

/** All the state of the settings dialog: theme, profile, language, notifications, backup and disk sync. */
export function useSettingsState(props: SettingsModalProps) {
  const { isOpen, onClose, initialSection = 'appearance', onToast } = props;
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection);
  const appearance = useAppearanceDraft(onClose);
  const profile = useProfileDraft(onClose);
  const prefs = usePrefsDrafts(onClose);
  const backup = useBackupState(onToast, profile.showBottomToast);

  // Sync section and theme when the dialog opens
  useResetWhen([isOpen, initialSection], () => {
    if (isOpen) {
      setActiveSection(initialSection);
      appearance.resetAppearance();
    }
  });

  return { isOpen, onClose, initialSection, onToast, activeSection, setActiveSection, ...appearance, ...profile, ...backup, ...prefs };
}

export type SettingsState = ReturnType<typeof useSettingsState>;
