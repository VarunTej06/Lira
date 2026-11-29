import type React from 'react';
import { Modal } from '../common/Modal';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void;
  userName: string;
  userEmail: string;
  userInitials: string;
  setUserName: (v: string) => void;
  setUserEmail: (v: string) => void;
  setUserInitials: (v: string) => void;
}

/** Edit the local profile (name, email, initials). */
export const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose, onSave, userName, userEmail, userInitials, setUserName, setUserEmail, setUserInitials }) => (
  <Modal isOpen={isOpen} onClose={onClose} title="Profile & Account Settings" size="md">
    <div className="p-6 space-y-4 text-lira-text">
      <div className="flex items-center gap-4 p-4 bg-gray-50 rounded-xl border border-lira-border">
        <div className="w-14 h-14 rounded-full bg-lira-blue text-lira-on-blue font-bold text-lg flex items-center justify-center">
          {userInitials}
        </div>
        <div>
          <h4 className="font-bold text-lira-text text-base">{userName}</h4>
          <p className="text-xs text-lira-muted">{userEmail}</p>
          <span className="inline-block mt-1 text-3xs font-semibold uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
            Local Workspace Owner
          </span>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <label htmlFor="account-dropdown-full-name" className="block text-xs font-bold text-lira-muted uppercase mb-1">Full Name</label>
          <input id="account-dropdown-full-name"
            type="text"
            value={userName}
            onChange={e => setUserName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-lira-border rounded-lg focus:outline-none focus:border-lira-blue"
          />
        </div>
        <div>
          <label htmlFor="account-dropdown-email-address" className="block text-xs font-bold text-lira-muted uppercase mb-1">Email Address</label>
          <input id="account-dropdown-email-address"
            type="email"
            value={userEmail}
            onChange={e => setUserEmail(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-lira-border rounded-lg focus:outline-none focus:border-lira-blue"
          />
        </div>
        <div>
          <label htmlFor="account-dropdown-initials" className="block text-xs font-bold text-lira-muted uppercase mb-1">Initials</label>
          <input id="account-dropdown-initials"
            type="text"
            value={userInitials}
            maxLength={3}
            onChange={e => setUserInitials(e.target.value.toUpperCase())}
            className="w-24 px-3 py-2 text-sm font-bold border border-lira-border rounded-lg focus:outline-none focus:border-lira-blue"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-lira-border pt-4">
        <button type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm text-lira-muted hover:text-lira-text rounded-lg hover:bg-gray-100"
        >
          Cancel
        </button>
        <button type="button"
          onClick={onSave}
          className="px-4 py-2 text-sm font-semibold bg-lira-blue text-lira-on-blue rounded-lg hover:bg-lira-blue-hover"
        >
          Save Profile
        </button>
      </div>
    </div>
  </Modal>
);
