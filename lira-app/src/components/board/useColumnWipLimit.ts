import { useState, useEffect } from 'react';
import { appStorage } from '../../utils/appStorage';

/** The WIP limit saved for a column (by id or title), kept up to date when the limits change. */
export function useColumnWipLimit(id: string, title: string): number | undefined {
  // Read WIP limit configuration (object { [columnName]: number } or fallback)
  const [limit, setLimit] = useState<number | undefined>(() => {
    try {
      const raw = appStorage.get('lira_wip_limits');
      if (raw?.startsWith('{')) {
        const parsed = JSON.parse(raw);
        return parsed[id] || parsed[title] || parsed[id.toLowerCase()];
      }
      return undefined;
    } catch {
      return undefined;
    }
  });

  useEffect(() => {
    const handler = () => {
      try {
        const raw = appStorage.get('lira_wip_limits');
        if (raw?.startsWith('{')) {
          const parsed = JSON.parse(raw);
          setLimit(parsed[id] || parsed[title] || parsed[id.toLowerCase()]);
        } else {
          setLimit(undefined);
        }
      } catch {
        setLimit(undefined);
      }
    };
    window.addEventListener('lira_wip_limits_changed', handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener('lira_wip_limits_changed', handler);
      window.removeEventListener('storage', handler);
    };
  }, [id, title]);
  return limit;
}
