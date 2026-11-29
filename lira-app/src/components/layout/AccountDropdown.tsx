import { notifySaved } from '../common/savedToastStore';
import type React from 'react';
import { useState, useRef, useEffect } from 'react';
import { Avatar } from '../common/Avatar';
import { useClickOutside } from '../../hooks/useClickOutside';
import { appStorage } from '../../utils/appStorage';
import { AccountMenu } from './AccountMenu';
import { ProfileModal } from './ProfileModal';

export const AccountDropdown: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [userName, setUserName] = useState(() => appStorage.get('lira_user_name') || 'Varuntej Yadla');
  const [userEmail, setUserEmail] = useState(() => appStorage.get('lira_user_email') || 'yvaruntej0612@gmail.com');
  const [userInitials, setUserInitials] = useState(() => appStorage.get('lira_user_initials') || 'VY');

  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);


  const saveProfile = () => {
    const same = userName === (appStorage.get('lira_user_name') || 'Varuntej Yadla') && userEmail === (appStorage.get('lira_user_email') || 'yvaruntej0612@gmail.com') && userInitials === (appStorage.get('lira_user_initials') || 'VY');
    if (same) { setShowProfileModal(false); return; }
    const profile = {
      name: userName,
      email: userEmail,
      initials: userInitials,
      role: appStorage.get('lira_user_role') || 'MLOps & Platform Engineer',
    };
    appStorage.set('lira_user_profile', JSON.stringify(profile));
    appStorage.set('lira_user_name', userName);
    appStorage.set('lira_user_email', userEmail);
    appStorage.set('lira_user_initials', userInitials);
    notifySaved('Profile saved');
    setShowProfileModal(false);
  };

  return (
    <div ref={ref} className="relative">
      {/* Avatar Button Trigger */}
      {/* The name starts with the initials shown on the button, so voice control ("click V A") and screen readers agree with what is seen. */}
      <button aria-label={`${userInitials ?? ''} your account`.trim()} type="button"
        onClick={() => setOpen(v => !v)}
        className="w-10 h-10 rounded-full flex items-center justify-center bg-lira-nav border border-white/10 hover:border-white/30 transition-colors cursor-pointer"
        title="Your account"
      >
        <Avatar initials={userInitials} size="sm" />
      </button>

      {/* Popover matching Account Opions screen.png */}
      {open && <AccountMenu userName={userName} userEmail={userEmail} userInitials={userInitials} onClose={() => setOpen(false)} onOpenProfile={() => setShowProfileModal(true)} />}

      {/* Profile Modal */}
      <ProfileModal
        isOpen={showProfileModal} onClose={() => setShowProfileModal(false)} onSave={saveProfile}
        userName={userName} userEmail={userEmail} userInitials={userInitials}
        setUserName={setUserName} setUserEmail={setUserEmail} setUserInitials={setUserInitials}
      />
    </div>
  );
};
