import { CheckCircle2  } from 'lucide-react';
import type { SettingsState } from './useSettingsState';

interface ProfileFieldProps {
  id: string;
  label: string;
  type: 'text' | 'email';
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  maxLength?: number;
  mono?: boolean;
}

function ProfileField({ id, label, type, value, onChange, required, maxLength, mono }: ProfileFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-lira-muted uppercase mb-1">{label}</label>
      <input id={id}
        type={type}
        maxLength={maxLength}
        value={value}
        onChange={e => onChange(e.target.value)}
        required={required}
        className={`w-full px-3 py-2 text-sm border border-lira-border rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-lira-blue focus:border-lira-blue transition-all${mono ? ' font-mono' : ''}`}
      />
    </div>
  );
}

/** Name, email, initials and role. */
export function ProfileSection(s: SettingsState) {
  const { activeSection, name, setName, email, setEmail, initials, setInitials, role, setRole, profileSaved, handleSaveProfile } = s;
  return (
    <>
          {/* 3. Profile Section */}
          {activeSection === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div>
                <h3 className="text-base font-bold text-lira-text">Personal Profile</h3>
                <p className="text-xs text-lira-muted mt-1">
                  Manage your display name, contact email, initials, and role across your Liraspaces workspace.
                </p>
              </div>

              {/* Avatar Preview */}
              <div className="flex items-center gap-4 p-4 bg-gray-50 rounded-xl border border-lira-border">
                <div className="w-14 h-14 rounded-full bg-lira-blue text-lira-on-blue font-bold text-xl flex items-center justify-center">
                  {initials || 'VY'}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-lira-text">{name}</h4>
                  <p className="text-xs text-lira-muted">{email}</p>
                  <span className="inline-block mt-1 text-3xs font-semibold text-lira-blue bg-lira-blue-light border border-lira-border px-2 py-0.5 rounded-full">
                    {role}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ProfileField id="profile-section-full-name" label="Full Name" type="text" value={name} onChange={setName} required />
                <ProfileField id="profile-section-email-address" label="Email Address" type="email" value={email} onChange={setEmail} required />
                <ProfileField id="profile-section-initials-avatar" label="Initials (Avatar)" type="text" value={initials} onChange={v => setInitials(v.toUpperCase())} required maxLength={3} mono />
                <ProfileField id="profile-section-job-title-role" label="Job Title / Role" type="text" value={role} onChange={setRole} />
              </div>

              {profileSaved && (
                <div className="p-3 bg-emerald-50 text-emerald-800 text-xs rounded-lg border border-emerald-200 font-medium flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Profile saved successfully!
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-lira-border pt-4">
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold bg-lira-blue text-lira-on-blue rounded-lg hover:bg-lira-blue-hover transition-colors cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          )}
    </>
  );
}
