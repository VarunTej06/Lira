import { Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import type { Me } from '../auth/auth.service';
import { DbService } from '../db/db.service';
import { MetricsService } from '../observability/metrics.service';
import { addDays, previousWorkingDay } from './entry-days';
import { EntryScopeService } from './entry-scope.service';
import type { ListEntries } from './entry-schemas';
import { StandupEntriesService } from './standup-entries.service';

export interface StatusMove { key: string; title: string; from: string; to: string; at: string }
export interface ChangesOut { since: string; people: { userId: string; name: string; changes: StatusMove[] }[] }

interface TicketRow { key: string; title: string; assignee_id: string; log: unknown }

/** The most tickets read for one answer: a bound on the work, far above what a few people are assigned. */
const MAX_TICKETS = 2000;

const isMove = (v: unknown): v is { from: string; to: string; at: string } => {
  const m = v as Record<string, unknown> | null;
  return typeof m === 'object' && m !== null && typeof m.from === 'string' && typeof m.to === 'string' && typeof m.at === 'string';
};

/**
 * "Changed since the previous working day" beside each person's note (ADR-0013): for each person who wrote a note, the status moves
 * recorded on the tickets assigned to them that the reader may view. The ticket's own log has no actor, so this is "as recorded on the tickets".
 */
@Injectable()
export class EntryChangesService {
  private readonly db: DbService;
  private readonly access: AccessService;
  private readonly scopes: EntryScopeService;
  private readonly entries: StandupEntriesService;
  private readonly metrics: MetricsService;

  constructor(@Inject(DbService) db: DbService, @Inject(AccessService) access: AccessService, @Inject(EntryScopeService) scopes: EntryScopeService,
    @Inject(StandupEntriesService) entries: StandupEntriesService, @Inject(MetricsService) metrics: MetricsService) {
    this.db = db;
    this.access = access;
    this.scopes = scopes;
    this.entries = entries;
    this.metrics = metrics;
  }

  async changes(me: Me, orgId: string, q: ListEntries): Promise<ChangesOut> {
    const covers = await this.scopes.resolve(me, orgId, q);
    this.metrics.inc('standup_entry_reads_total', { kind: 'changes' });
    const since = previousWorkingDay(q.day);
    const written = await this.entries.ofDay(me.user.id, orgId, q);
    const spaceIds = await this.readable(me, orgId, covers.spaceIds);
    const moves = new Map<string, StatusMove[]>();
    if (written.length > 0 && (spaceIds === null || spaceIds.length > 0)) {
      for (const t of await this.tickets(orgId, written.map(e => e.userId), spaceIds, covers.sprint, since)) {
        const mine = moves.get(t.assignee_id) ?? [];
        mine.push(...movesOf(t, since, addDays(q.day, 1)));
        moves.set(t.assignee_id, mine);
      }
    }
    const people = written.map(e => ({ userId: e.userId, name: e.name, changes: (moves.get(e.userId) ?? []).sort((a, b) => a.at.localeCompare(b.at)) }));
    return { since, people };
  }

  /** The spaces to read tickets from: the scope's own, limited to the ones this reader may view. Null means every space (an Owner or Admin on a scope with no space of its own). */
  private async readable(me: Me, orgId: string, covered: number[] | null): Promise<number[] | null> {
    const visible = await this.access.visible(me, orgId, 'space');
    if (visible === 'all') return covered;
    const may = [...visible].filter(([, level]) => level !== 'none').map(([id]) => Number(id));
    return covered === null ? may : covered.filter(id => may.includes(id));
  }

  /** One read for every person: the tickets assigned to them in the spaces, touched since the day (a status move touches the ticket), in the sprint if one is named. */
  private async tickets(orgId: string, people: string[], spaceIds: number[] | null, sprint: string | null, since: string): Promise<TicketRow[]> {
    const rows = await this.db.query<TicketRow>(
      `SELECT t.key, t.title, t.assignee_id, t.doc->'statusLog' AS log FROM tickets t
        WHERE t.org_id = $1 AND t.assignee_id = ANY($2::uuid[]) AND t.updated_at >= $3::date AND t.doc ? 'statusLog'
          AND ($4::bigint[] IS NULL OR t.space_id = ANY($4::bigint[]))
          AND ($5::text IS NULL OR COALESCE(NULLIF(t.doc->>'sprint', ''), to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM')) = $5)
        ORDER BY t.id LIMIT ${MAX_TICKETS}`,
      [orgId, people, since, spaceIds, sprint]);
    return rows.rows;
  }
}

/** The moves in a ticket's status log from `since` up to the end of the day asked for (`before` is the next day); a log that is not the list it should be, or an entry that is odd, is skipped. */
function movesOf(t: TicketRow, since: string, before: string): StatusMove[] {
  if (!Array.isArray(t.log)) return [];
  return t.log.filter(isMove).filter(m => m.at >= since && m.at < before).map(m => ({ key: t.key, title: t.title, from: m.from, to: m.to, at: m.at }));
}
