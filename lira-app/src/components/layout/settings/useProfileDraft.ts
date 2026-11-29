import type React from 'react';
import { useState } from 'react';
import { notifySaved } from '../../common/savedToastStore';
import { cleanProfile, loadProfile, saveProfile } from '../../../utils/userPrefs';

/** The profile form of the settings dialog, and the short toast shown at the bottom of the dialog. */
export function useProfileDraft(onClose: () => void) {
  const [profile] = useState(loadProfile);
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [initials, setInitials] = useState(profile.initials);
  const [role, setRole] = useState(profile.role);
  const [profileSaved, setProfileSaved] = useState(false);

  const [bottomToast, setBottomToast] = useState<string | null>(null);
  const showBottomToast = (msg: string = '✓ Saved') => {
    setBottomToast(msg);
    setTimeout(() => setBottomToast(null), 2000);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    const updated = cleanProfile({ name, email, initials, role });
    if (JSON.stringify(updated) === JSON.stringify(profile)) { onClose(); return; }
    saveProfile(updated);
    notifySaved('Profile saved');
    onClose(); // saving closes the dialog
  };

  return { name, setName, email, setEmail, initials, setInitials, role, setRole, profileSaved, setProfileSaved, bottomToast, setBottomToast, showBottomToast, handleSaveProfile };
}
