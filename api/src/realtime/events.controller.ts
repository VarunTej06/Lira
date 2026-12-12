import { Controller, Get, HttpException, HttpStatus, Inject, Param, Req, Res, UseGuards } from '@nestjs/common';
import { runInScope } from '../db/scope';
import type { Response } from 'express';
import { AccessService } from '../access/access.service';
import { roleIn } from '../access/org-access';
import { AuthService, type Me } from '../auth/auth.service';
import { mayReadShared } from '../kv/kv.controller';
import { ClientGuard } from '../auth/client.guard';
import { SessionGuard, type AuthedRequest } from '../auth/session.guard';
import { ChangesService, MAX_STREAMS_PER_PERSON, type Change } from './changes.service';

/** A comment every so often keeps proxies from closing a quiet stream. */
const HEARTBEAT_MS = 25_000;
/** A stream ends after this long and the page opens a new one, which checks the session again. */
const LIFETIME_MS = 55 * 60_000;

/** The stream of "something changed" notes for one organisation, as server-sent events. */
@Controller('orgs/:orgId/events')
@UseGuards(ClientGuard, SessionGuard)
export class EventsController {
  private readonly changes: ChangesService;
  private readonly access: AccessService;
  private readonly auth: AuthService;

  constructor(@Inject(ChangesService) changes: ChangesService, @Inject(AccessService) access: AccessService, @Inject(AuthService) auth: AuthService) {
    this.changes = changes;
    this.access = access;
    this.auth = auth;
  }

  @Get()
  stream(@Param('orgId') orgId: string, @Req() req: AuthedRequest, @Res() res: Response): void {
    roleIn(req.me, orgId); // a stranger to the organisation gets "not found"
    if (this.changes.openFor(req.me.user.id) >= MAX_STREAMS_PER_PERSON) throw new HttpException('Too many open windows. Close one and try again.', HttpStatus.TOO_MANY_REQUESTS);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 5000\n\n');

    const sessionId = req.sessionId; // the token may be replaced while the stream is open; the session itself stays
    const hear = async (change: Change): Promise<void> => {
      // The session and the person's access are checked again for each note, so someone removed or logged out stops hearing at once.
      const me = await this.auth.meOfSession(sessionId);
      if (!me?.organisations.some(o => o.orgId.toLowerCase() === orgId.toLowerCase())) { stop(); return; }
      if (!(await this.mayHear(me, orgId, change))) return;
      res.write(`data: ${JSON.stringify(change)}\n\n`);
    };
    // A note arrives from the database listener, outside this request: check it in this stream's organisation, as the request itself was.
    const unsubscribe = this.changes.subscribe(orgId, req.me.user.id, change => { void runInScope({ org: orgId.toLowerCase() }, () => hear(change)).catch(() => undefined); });
    const beat = setInterval(() => res.write(': keep-alive\n\n'), HEARTBEAT_MS);
    const limit = setTimeout(() => stop(), LIFETIME_MS);
    function stop(): void { clearInterval(beat); clearTimeout(limit); unsubscribe(); res.end(); }
    req.on('close', () => { clearInterval(beat); clearTimeout(limit); unsubscribe(); });
  }

  /**
   * A note goes only to someone who could read what it is about, by the same rule as the list it points at: a space's notes to those who
   * see the space, the shared settings to Owner and Admin, invitations to those who manage access. Stand-up calls and objects go to the
   * whole organisation, because the note names nothing and each list is filtered for the person when the page asks for it again.
   */
  private async mayHear(me: Me, orgId: string, change: Change): Promise<boolean> {
    if (change.kind === 'settings') return mayReadShared(roleIn(me, orgId));
    if (change.kind === 'invitation') return this.access.canManageAccess(me, orgId);
    return change.spaceId === null || (await this.access.levelOn(me, orgId, 'space', change.spaceId)) !== 'none';
  }
}
