import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import type { Me } from '../auth/auth.service';
import { DbService } from '../db/db.service';
import { ObjectsService } from '../objects/objects.service';

export interface EntryScope { scopeType: 'org' | 'space' | 'project' | 'sprint'; scopeId?: string }

/** The tickets a scope stands for: these spaces (null: every space the reader may view), and, for a sprint, only the tickets in it (null: any). */
export interface ScopeTickets { spaceIds: number[] | null; sprint: string | null }

const SPACE = /^space:([1-9][0-9]{0,9})$/;
const PROJECT = /^project:([A-Za-z0-9_.:-]{1,80})$/;
const SPRINT = /^sprint:([0-9]{4}-[0-9]{2}(?:-[0-9]{2})?):(all|[1-9][0-9]{0,9})$/;
const notFound = () => new NotFoundException('Not found.');

/**
 * Who may see a stand-up scope (ADR-0013), and which tickets it covers. The organisation is for every member but a Guest, who is invited to
 * particular spaces and does not read the whole team's notes (owner, 12 Dec 2026). A space or project needs View on it. A sprint for all spaces
 * is not an object the server holds one row of for each scope, so every member but a Guest may read it (what a reader sees of its tickets is
 * still limited to the spaces they may view); a sprint pinned to one space needs View on that space, like the space itself. A scope the reader
 * cannot see, or that names nothing real, is "not found", never "forbidden".
 */
@Injectable()
export class EntryScopeService {
  private readonly db: DbService;
  private readonly access: AccessService;
  private readonly objects: ObjectsService;

  constructor(@Inject(DbService) db: DbService, @Inject(AccessService) access: AccessService, @Inject(ObjectsService) objects: ObjectsService) {
    this.db = db;
    this.access = access;
    this.objects = objects;
  }

  async resolve(me: Me, orgId: string, scope: EntryScope): Promise<ScopeTickets> {
    const guest = this.access.role(me, orgId) === 'guest'; // a stranger to the organisation gets "not found" before anything else is looked at
    const id = scope.scopeId ?? '';
    if (scope.scopeType === 'org') {
      if (guest) throw notFound();
      return { spaceIds: null, sprint: null };
    }
    if (scope.scopeType === 'space') return this.space(me, orgId, id);
    if (scope.scopeType === 'project') return this.project(me, orgId, id);
    return this.sprint(me, orgId, id, guest);
  }

  private async space(me: Me, orgId: string, id: string): Promise<ScopeTickets> {
    const m = SPACE.exec(id);
    if (!m) throw notFound();
    await this.requireViewable(me, orgId, m[1]);
    return { spaceIds: [Number(m[1])], sprint: null };
  }

  /** The space must be in the organisation and the reader must have View on it; otherwise it is "not found". */
  private async requireViewable(me: Me, orgId: string, spaceId: string): Promise<void> {
    const exists = await this.db.query('SELECT 1 FROM spaces WHERE org_id = $1 AND id = $2', [orgId, spaceId]);
    if (exists.rowCount === 0 || (await this.access.levelOn(me, orgId, 'space', spaceId)) === 'none') throw notFound();
  }

  /** A project's tickets are those of the space it is tied to. */
  private async project(me: Me, orgId: string, id: string): Promise<ScopeTickets> {
    const m = PROJECT.exec(id);
    if (!m) throw notFound();
    const project = await this.objects.requireLevel(me, orgId, 'project', m[1], 'view');
    const space = project.doc.spaceId;
    return { spaceIds: typeof space === 'number' && Number.isInteger(space) && space > 0 ? [space] : [], sprint: null };
  }

  /** `sprint:2026-11:all` covers every space (or the ones the sprint names); `sprint:2026-11:6` one space. */
  private async sprint(me: Me, orgId: string, id: string, guest: boolean): Promise<ScopeTickets> {
    const m = SPRINT.exec(id);
    if (!m) throw notFound();
    if (m[2] !== 'all') {
      await this.requireViewable(me, orgId, m[2]);
      return { spaceIds: [Number(m[2])], sprint: m[1] };
    }
    if (guest) throw notFound();
    const named = await this.db.query<{ space_ids: number[] | null }>("SELECT space_ids FROM sprints WHERE org_id = $1 AND scope = 'all' AND key = $2", [orgId, m[1]]);
    const ids = named.rows[0]?.space_ids;
    return { spaceIds: ids?.length ? ids : null, sprint: m[1] };
  }
}
