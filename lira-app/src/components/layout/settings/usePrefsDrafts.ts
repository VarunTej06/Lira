import { useState, useRef } from 'react';
import { notifySaved } from '../../common/savedToastStore';
import { loadLocale, loadNotificationPrefs, saveLocale, saveNotificationPrefs } from '../../../utils/userPrefs';

/** The language, time zone and notification choices of the settings dialog; saving closes the dialog, or just closes it when nothing changed. */
export function usePrefsDrafts(onClose: () => void) {
  const [language, setLanguage] = useState(() => loadLocale().language);
  const [timeZone, setTimeZone] = useState(() => loadLocale().timeZone);
  const [generalSaved, setGeneralSaved] = useState(false);
  const initialLocale = useRef({ language, timeZone });

  const handleSaveGeneral = () => {
    if (language === initialLocale.current.language && timeZone === initialLocale.current.timeZone) { onClose(); return; }
    saveLocale({ language, timeZone });
    notifySaved('General settings saved');
    onClose();
  };

  const [notificationPrefs, setNotificationPrefs] = useState(loadNotificationPrefs);
  const [notifSaved, setNotifSaved] = useState(false);
  const initialNotif = useRef(JSON.stringify(notificationPrefs));

  const handleSaveNotifications = () => {
    if (JSON.stringify(notificationPrefs) === initialNotif.current) { onClose(); return; }
    saveNotificationPrefs(notificationPrefs);
    notifySaved('Notification preferences saved');
    onClose();
  };

  return { language, setLanguage, timeZone, setTimeZone, generalSaved, setGeneralSaved, handleSaveGeneral, notificationPrefs, setNotificationPrefs, notifSaved, setNotifSaved, handleSaveNotifications };
}
