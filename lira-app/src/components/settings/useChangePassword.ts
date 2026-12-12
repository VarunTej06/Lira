import { useState, type FormEvent } from 'react';
import { changePassword } from '../../services/sessionsApi';
import { pushToast } from '../common/toastStore';
import { validateAuth } from '../../utils/authForm';

export interface PasswordErrors { currentPassword?: string; newPassword?: string; form?: string }

/** The change-password form: the same length rule as sign-up, the server's word on a wrong current password, and a popup on success. */
export function useChangePassword(onChanged: () => void) {
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: PasswordErrors = {};
    if (!currentPassword) found.currentPassword = 'Enter your current password.';
    const weak = validateAuth('signup', { name: 'x', email: 'x@x.xx', password: newPassword }).password;
    if (weak) found.newPassword = weak.replace('Enter your password.', 'Enter a new password.');
    setErrors(found);
    if (found.currentPassword || found.newPassword) return;
    setBusy(true);
    const r = await changePassword(currentPassword, newPassword);
    setBusy(false);
    if (r.ok) {
      setCurrent(''); setNew('');
      pushToast({ kind: 'success', text: 'Password changed. Your other devices were signed out.' });
      onChanged();
      return;
    }
    const { currentPassword: current, newPassword: next } = r.fields ?? {};
    setErrors({ currentPassword: current, newPassword: next, form: current || next ? undefined : r.message });
  }

  return { currentPassword, newPassword, setCurrent, setNew, errors, busy, submit };
}
