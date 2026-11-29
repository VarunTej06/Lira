import type { RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { confirmDialog } from '../common/dialogStore';
import { copyText } from '../common/copyText';
import { notifySaved } from '../common/savedToastStore';
import { duplicateDashboard, removeDashboard } from '../../utils/dashboards/store';
import type { DataCtx } from '../../utils/dashboards/metrics';
import { downloadText, saveSnapshotFile, snapshotFileName, snapshotMarkdown } from '../../utils/dashboards/snapshot';
import type { Dashboard } from '../../utils/dashboards/types';

/** Saves the dashboard area as a PNG picture. Says whether it worked. */
async function savePicture(node: HTMLElement, fileName: string): Promise<boolean> {
  try {
    const { toPng } = await import('html-to-image');
    const bg = getComputedStyle(document.body).backgroundColor || '#ffffff';
    const url = await toPng(node, { pixelRatio: 2, backgroundColor: bg, filter: n => !(n as HTMLElement).classList?.contains('no-print') });
    const a = document.createElement('a');
    a.href = url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    return true;
  } catch {
    return false;
  }
}

interface Args {
  dashboard: Dashboard;
  ctx: DataCtx;
  /** The part of the page that is exported and printed. */
  printRef: RefObject<HTMLDivElement | null>;
  change: (fn: (d: Dashboard) => Dashboard) => void;
  closeMenu: () => void;
}

/** What the buttons of an open dashboard do: export it, take a snapshot, copy its link, duplicate it or delete it. */
export function useDashboardActions({ dashboard, ctx, printRef, change, closeMenu }: Args) {
  const navigate = useNavigate();
  const markdown = () => downloadText(snapshotFileName(dashboard, new Date()), snapshotMarkdown(dashboard, ctx));

  const takeSnapshot = async (): Promise<string | undefined> => {
    const r = await saveSnapshotFile(snapshotFileName(dashboard, new Date()), snapshotMarkdown(dashboard, ctx));
    if (r.ok) change(d => ({ ...d, snapshot: { ...(d.snapshot ?? { enabled: false, day: 1, hour: 9 }), lastRun: new Date().toISOString() } }));
    return r.ok ? r.file : undefined;
  };
  const exportPng = async () => {
    closeMenu();
    if (!printRef.current) return;
    const ok = await savePicture(printRef.current, `${snapshotFileName(dashboard, new Date()).replace(/\.md$/, '')}.png`);
    notifySaved(ok ? 'Picture saved' : 'Could not make the picture');
  };
  const share = async () => {
    if (await copyText(`${window.location.origin}/dashboards/${dashboard.id}`)) notifySaved('Link copied');
  };
  const deleteDashboard = async () => {
    closeMenu();
    const ok = await confirmDialog({ title: 'Delete dashboard', message: `Delete "${dashboard.name}"? The widgets and alerts on it are removed. Your tickets are not touched.`, confirmLabel: 'Delete dashboard', tone: 'danger' });
    if (ok) { removeDashboard(dashboard.id); navigate('/dashboards'); }
  };
  const duplicate = () => {
    closeMenu();
    const c = duplicateDashboard(dashboard.id);
    if (c) navigate(`/dashboards/${c.id}`);
  };

  return { markdown, takeSnapshot, exportPng, share, deleteDashboard, duplicate };
}
