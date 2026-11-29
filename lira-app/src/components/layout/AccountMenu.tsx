import type React from 'react';
import { User, Settings, Users, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { alertDialog } from '../common/dialogStore';
import { appStorage } from '../../utils/appStorage';
import { isHosted } from '../../utils/edition';
import { WORKSPACE_KEY, activeOrg, organisations, workspaceLabel } from '../../utils/hostedOrg';
import { goTo } from '../../utils/navigate';
import { logout } from '../../services/authApi';
import { reportError } from '../../utils/reportError';

interface AccountMenuProps {
  userName: string;
  userEmail: string;
  userInitials: string;
  onClose: () => void;
  onOpenProfile: () => void;
}

/** The popover under the avatar: who you are, profile, settings, workspace switch and log out. */
export const AccountMenu: React.FC<AccountMenuProps> = ({ userName, userEmail, userInitials, onClose: closeMenu, onOpenProfile }) => {
  const navigate = useNavigate();
  return (
    <div className="absolute top-full right-0 mt-2 w-72 bg-white text-lira-text border border-lira-border rounded-xl z-50 overflow-hidden transition-all duration-150 animate-scale-in">
      {/* Header */}
      <div className="p-4 flex items-center gap-3.5 bg-gray-50/70 border-b border-lira-border">
        <div className="w-12 h-12 rounded-full bg-lira-blue text-lira-on-blue font-bold text-base flex items-center justify-center flex-shrink-0">
          {userInitials}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-lira-text leading-tight truncate">{userName}</h3>
          <p className="text-xs text-lira-muted truncate mt-0.5">{userEmail}</p>
        </div>
      </div>

      {/* Menu items */}
      <div className="py-1 text-sm">
        <button type="button"
          onClick={() => { closeMenu(); onOpenProfile(); }}
          className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-lira-text transition-colors cursor-pointer text-left"
        >
          <User className="w-4 h-4 text-gray-500" />
          <span>Profile</span>
        </button>

        <button type="button"
          onClick={() => { closeMenu(); if (isHosted()) navigate('/settings'); else onOpenProfile(); }}
          className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-lira-text transition-colors cursor-pointer text-left"
        >
          <Settings className="w-4 h-4 text-gray-500" />
          <span>{isHosted() ? 'Settings' : 'Account settings'}</span>
        </button>

        <div className="border-t border-lira-border my-1" />

        {isHosted() && organisations().length > 1 && organisations().map(o => (
          <button type="button" key={o.orgId} aria-current={o.orgId === activeOrg() ? 'true' : undefined} onClick={() => { closeMenu(); if (o.orgId !== activeOrg()) { appStorage.set(WORKSPACE_KEY, o.orgId); goTo('/app'); } }}
            className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-lira-text transition-colors cursor-pointer text-left">
            <Users className="w-4 h-4 text-gray-500" />
            <span className={`truncate ${o.orgId === activeOrg() ? 'font-bold' : ''}`}>{workspaceLabel(o)}</span>
          </button>
        ))}

        {!isHosted() && <button type="button"
          onClick={() => { closeMenu(); void alertDialog({ title: 'Switch account', message: 'The active user is the only configured local profile (Varuntej Yadla).' }); }}
          className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-lira-text transition-colors cursor-pointer text-left"
        >
          <Users className="w-4 h-4 text-gray-500" />
          <span>Switch account</span>
        </button>}

        <button type="button"
          onClick={() => {
            closeMenu();
            if (isHosted()) { void logout().then(() => { appStorage.remove(WORKSPACE_KEY); goTo('/login'); }).catch(reportError('sign out')); return; }
            void alertDialog({ title: 'Log out', message: 'Offline session: Liraspaces runs on your own computer and needs no cloud login.' });
          }}
          className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-red-50 text-red-600 transition-colors cursor-pointer text-left"
        >
          <LogOut className="w-4 h-4 text-red-500" />
          <span>Log out</span>
        </button>
      </div>
    </div>
  );
};
