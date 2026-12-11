import { refreshCollections, refreshSharedKv } from './kvMirror';
import { refreshFromServer } from './hostedRefresh';
import { refreshHostedSprints } from './hostedSprints';

/** How long to wait for more notes before asking the server, so a burst of changes is one refresh. */
const DELAY_MS = 250;

/** The same list as the server's (api/src/realtime/changes.service.ts). Tickets and spaces name a space; the rest are about the whole organisation (an attachment note names a space too, but the screens that care read their own lists). */
const KINDS = ['ticket', 'space', 'object', 'standup', 'settings', 'invitation', 'attachment', 'sprint'] as const;
export type NoteKind = typeof KINDS[number];
type OrgKind = Exclude<NoteKind, 'ticket' | 'space'>;
export interface Note { kind: NoteKind; spaceId: number | null }

/** Sent on `window` with the kind as `detail` when calls or invitations changed: those lists live in their screens, which load again (useLiveCount). */
export const LIVE_EVENT = 'lira-live-change';
const announce = (kind: OrgKind) => async () => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: kind })); };

/** What to read again for each kind that is about the whole organisation. */
const REFRESH: Record<OrgKind, () => Promise<void>> = {
  object: refreshCollections, settings: refreshSharedKv, standup: announce('standup'), invitation: announce('invitation'), attachment: announce('attachment'), sprint: refreshHostedSprints,
};
const ORG_KINDS = Object.keys(REFRESH) as OrgKind[];

let source: EventSource | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let wantedSpaces = new Set<number | null>();
let wantedOrg = new Set<OrgKind>();
let dropped = false;

const isKind = (value: unknown): value is NoteKind => KINDS.some(k => k === value);

/** A note from the server is `{ kind, spaceId }`; anything else is ignored (undefined). */
export function noteOf(data: unknown): Note | undefined {
  if (typeof data !== 'string') return undefined;
  let note: unknown;
  try { note = JSON.parse(data); } catch { return undefined; }
  const n = note as { kind?: unknown; spaceId?: unknown } | null;
  if (!isKind(n?.kind)) return undefined;
  if (n.spaceId === null) return { kind: n.kind, spaceId: null };
  return typeof n.spaceId === 'number' && Number.isInteger(n.spaceId) ? { kind: n.kind, spaceId: n.spaceId } : undefined;
}

function later(note: Note | 'everything'): void {
  if (note === 'everything') { wantedSpaces.add(null); wantedOrg = new Set(ORG_KINDS); }
  else if (note.kind === 'ticket' || note.kind === 'space') wantedSpaces.add(note.spaceId);
  else wantedOrg.add(note.kind);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    const spaces = wantedSpaces; const org = wantedOrg;
    wantedSpaces = new Set(); wantedOrg = new Set();
    // One space is refreshed on its own; anything about everything (or two or more spaces) is one full refresh.
    if (spaces.size > 0) void refreshFromServer(spaces.size === 1 ? [...spaces][0] : null).catch(() => undefined);
    for (const kind of org) void REFRESH[kind]().catch(() => undefined);
  }, DELAY_MS);
}

/** Opens the stream of changes for the organisation, once. The browser reconnects by itself; after a break everything is refreshed, in case a note was missed. */
export function startHostedLive(orgId: string): void {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource(`/api/orgs/${encodeURIComponent(orgId)}/events`);
  source.onmessage = e => { const note = noteOf(e.data); if (note) later(note); };
  source.onerror = () => { dropped = true; };
  source.onopen = () => { if (dropped) { dropped = false; later('everything'); } };
}

export function stopHostedLive(): void {
  source?.close();
  source = undefined;
  if (timer) clearTimeout(timer);
  timer = undefined; wantedSpaces = new Set(); wantedOrg = new Set(); dropped = false;
}
