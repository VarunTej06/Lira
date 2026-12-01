import type React from 'react';
import { Sun, HardDrive, User, Bell, Monitor, Smartphone, Users } from 'lucide-react';
import { isHosted } from '../../../utils/edition';
import type { SettingsSection, SettingsState } from './useSettingsState';

const NAV_ITEMS: { section: SettingsSection; label: string; icon: React.ReactNode }[] = [
  { section: 'appearance', label: 'Appearance', icon: <Sun className="w-4 h-4 flex-shrink-0" /> },
  { section: 'backup', label: 'Export & Backup', icon: <HardDrive className="w-4 h-4 flex-shrink-0" /> },
  { section: 'devices', label: 'Other devices', icon: <Smartphone className="w-4 h-4 flex-shrink-0" /> },
  { section: 'profile', label: 'Profile', icon: <User className="w-4 h-4 flex-shrink-0" /> },
  { section: 'people', label: 'People and teams', icon: <Users className="w-4 h-4 flex-shrink-0" /> },
];

/** Pages the hosted edition replaces with its own (the account pages and the organisation's users and teams). */
const LOCAL_ONLY: SettingsSection[] = ['appearance', 'people'];

const SYSTEM_ITEMS: typeof NAV_ITEMS = [
  { section: 'general', label: 'General & Locale', icon: <Monitor className="w-4 h-4 flex-shrink-0" /> },
  { section: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4 flex-shrink-0" /> },
];

/** The list of settings pages on the left. */
export function SettingsNav(s: SettingsState) {
  const { activeSection, setActiveSection } = s;
  const button = ({ section, label, icon }: (typeof NAV_ITEMS)[number]) => (
    <button type="button" key={section}
      onClick={() => setActiveSection(section)}
      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer text-left whitespace-nowrap ${
        activeSection === section
          ? 'bg-lira-blue text-lira-on-blue'
          : 'text-gray-700 hover:bg-gray-100'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
  return (
    <>
        {/* Left Sidebar Navigation */}
        <div className="w-full md:w-56 bg-gray-50 border-b md:border-b-0 md:border-r border-lira-border p-3 flex flex-row md:flex-col gap-1 overflow-x-auto flex-shrink-0">
          <div className="hidden md:block px-3 py-1.5 text-3xs font-bold text-gray-400 uppercase tracking-wider">
            Workspace Settings
          </div>

          {NAV_ITEMS.filter(item => !(isHosted() && LOCAL_ONLY.includes(item.section))).map(button)}

          <div className="hidden md:block my-2 border-t border-lira-border" />
          <div className="hidden md:block px-3 py-1 text-3xs font-bold text-gray-400 uppercase tracking-wider">
            System
          </div>

          {SYSTEM_ITEMS.map(button)}
        </div>
    </>
  );
}
