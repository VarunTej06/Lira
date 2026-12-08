import type React from 'react';
import { useState, useEffect, useRef, useMemo } from 'react';
import { Bell } from 'lucide-react';
import type { Issue } from '../../../types/issue';
import { useClickOutside } from './shared';
import { buildNotifications } from '../../../utils/notifications';
import { useBlockedFiles } from '../../../hooks/useBlockedFiles';
import { NotificationsPanel, type NotificationTab } from './NotificationsPanel';

export const NotificationsBell: React.FC<{
  issues: Issue[];
  onSelectIssue?: (issue: Issue) => void;
}> = ({ issues, onSelectIssue }) => {
  const [open, setOpen] = useState(false);
  const [hasUnread, setHasUnread] = useState(true);
  const [activeTab, setActiveTab] = useState<NotificationTab>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  const blocked = useBlockedFiles();
  const notifications = useMemo(() => buildNotifications(issues, blocked), [issues, blocked]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter(n => {
      if (activeTab !== 'all' && n.category !== activeTab) return false;
      if (onlyUnread && !hasUnread) return false;
      return true;
    });
  }, [notifications, activeTab, onlyUnread, hasUnread]);

  return (
    <div ref={ref} className="relative">
      <button aria-label="Notifications" type="button"
        onClick={() => setOpen(v => !v)}
        className={`relative w-10 h-10 rounded-full flex items-center justify-center bg-lira-nav border border-white/10 hover:border-white/30 transition-colors cursor-pointer ${
          open ? 'text-white ring-1 ring-white/40' : 'text-white/75 hover:text-white'
        }`}
        title="Notifications Center"
      >
        <Bell className="w-4.5 h-4.5" style={{ width: 18, height: 18 }} />
        {hasUnread && <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full border border-lira-nav" />}
      </button>

      {open && (
        <NotificationsPanel
          notifications={filteredNotifications} hasUnread={hasUnread} onlyUnread={onlyUnread} setOnlyUnread={setOnlyUnread}
          activeTab={activeTab} setActiveTab={setActiveTab} onMarkAllRead={() => setHasUnread(false)}
          onOpen={issue => { onSelectIssue?.(issue); setOpen(false); }}
        />
      )}
    </div>
  );
};
