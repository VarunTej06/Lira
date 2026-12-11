import type { CallScopeType } from '../utils/callScopes';
import type { Repeat } from '../utils/standupSchedule';
import { send } from './authApi';

/** Hosted edition: stand-up calls (api/src/standups). Owner and Admin schedule them; people who are invited see them and open the link. */
export interface Invitee { type: 'user' | 'team'; id: string }
export interface Standup {
  scopeType: CallScopeType; scopeId: string; scopeName: string;
  id: string; title: string; startsAt: string; durationMinutes: number; link: string; linkSource: 'pasted' | 'meet';
  repeat: Repeat; repeatUntil: string | null; timeZone: string; invitees: Invitee[] | null;
}
export interface CreatedStandup extends Standup { emailed: { sent: number; total: number } }
export interface Audience { people: { id: string; name: string; email: string }[]; teams: { id: string; name: string }[]; canMakeMeetLink: boolean }
/** No `link` means: make a Google Meet link (when Google is connected). */
export interface StandupInput { scopeType?: CallScopeType; scopeId?: string; scopeName?: string; title: string; startsAt: string; durationMinutes: number; timeZone: string; link?: string; repeat?: Repeat; repeatUntil?: string; invitees: Invitee[] }
/** `calendar` is false for a connection made before calls could go into the calendar: the Owner approves once more to turn it on. */
export interface GoogleStatus { configured: boolean; connected: boolean; email: string | null; calendar?: boolean }

/** The call services a link may point to; the server checks the same list. */
const MEETING_HOSTS = ['meet.google.com', 'teams.microsoft.com', 'teams.live.com'];

/** True for an https link to Google Meet or Microsoft Teams. Used before a link is shown as something to click. */
export function isMeetingLink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && MEETING_HOSTS.includes(url.hostname.toLowerCase());
  } catch { return false; }
}

const base = (orgId: string) => `/api/orgs/${encodeURIComponent(orgId)}/standups`;

export const listStandups = (orgId: string) => send<Standup[]>('GET', base(orgId));
export const standupAudience = (orgId: string) => send<Audience>('GET', `${base(orgId)}/audience`);
export const createStandup = (orgId: string, input: StandupInput) => send<CreatedStandup>('POST', base(orgId), input);
export const updateStandup = (orgId: string, id: string, input: Partial<StandupInput>) => send<Standup>('PATCH', `${base(orgId)}/${id}`, input);
export const googleStatus = (orgId: string) => send<GoogleStatus>('GET', `/api/orgs/${encodeURIComponent(orgId)}/google`);
/** Where to send the Owner to sign in at Google and agree. */
export const startGoogleConnect = (orgId: string) => send<{ url: string }>('POST', `/api/orgs/${encodeURIComponent(orgId)}/google/connect`);
export const disconnectGoogle = (orgId: string) => send<void>('DELETE', `/api/orgs/${encodeURIComponent(orgId)}/google`);

export const deleteStandup = (orgId: string, id: string) => send<void>('DELETE', `${base(orgId)}/${id}`);

/** Written stand-up notes (ADR-0013): one note per person, scope and day. The scope is a call's scope; the organisation has no id. */
export interface EntryScope { scopeType: CallScopeType; scopeId: string }
export interface StandupEntry { id: string; userId: string; name: string; day: string; done: string; doing: string; blockers: string; version: number; updatedAt: string; mine: boolean }
export interface EntryText { done: string; doing: string; blockers: string }
export interface PersonChanges { userId: string; name: string; changes: { key: string; title: string; from: string; to: string; at: string }[] }
export interface ChangesSince { people: PersonChanges[]; since: string }

const entries = (orgId: string) => `/api/orgs/${encodeURIComponent(orgId)}/standup-entries`;
/** The scope as the API wants it in a query: an organisation note has no scope id. */
const scopeQuery = (s: EntryScope, extra: Record<string, string | undefined>): string => {
  const q = new URLSearchParams({ scopeType: s.scopeType });
  if (s.scopeId) q.set('scopeId', s.scopeId);
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) q.set(k, v);
  return q.toString();
};
const scopeBody = (s: EntryScope) => (s.scopeId ? { scopeType: s.scopeType, scopeId: s.scopeId } : { scopeType: s.scopeType });

export const listEntries = (orgId: string, scope: EntryScope, day: string) => send<{ entries: StandupEntry[] }>('GET', `${entries(orgId)}?${scopeQuery(scope, { day })}`);
export const entryHistory = (orgId: string, scope: EntryScope, range: { from: string; to: string; userId?: string; cursor?: string; limit?: number }) =>
  send<{ entries: StandupEntry[]; nextCursor: string | null }>('GET', `${entries(orgId)}/history?${scopeQuery(scope, { from: range.from, to: range.to, userId: range.userId, cursor: range.cursor, limit: range.limit?.toString() })}`);
/** First save has no version; a later save sends the version it read, and a stale one is a 409. */
export const saveMyEntry = (orgId: string, scope: EntryScope, day: string, text: EntryText, version?: number) =>
  send<StandupEntry>('PUT', `${entries(orgId)}/mine`, { ...scopeBody(scope), day, ...text, ...(version === undefined ? {} : { version }) });
export const deleteMyEntry = (orgId: string, scope: EntryScope, day: string, version: number) => send<void>('DELETE', `${entries(orgId)}/mine`, { ...scopeBody(scope), day, version });
export const entryChanges = (orgId: string, scope: EntryScope, day: string) => send<ChangesSince>('GET', `${entries(orgId)}/changes?${scopeQuery(scope, { day })}`);
