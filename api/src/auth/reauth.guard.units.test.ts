import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PeopleController } from '../people/people.controller';
import { SpacesController } from '../spaces/spaces.controller';
import type { Config } from '../config';
import type { DbService } from '../db/db.service';
import { ClientGuard } from './client.guard';
import { MeSessionsController } from './me-sessions.controller';
import { ReauthGuard } from './reauth.guard';
import { SessionGuard } from './session.guard';

const context = (req: object) => ({ switchToHttp: () => ({ getRequest: () => req }) }) as unknown as ExecutionContext;
const request = { sessionId: 's1', me: { user: { id: 'u1' } } };
const guardWith = (rows: { recent: boolean }[]) => {
  const query = vi.fn(async () => ({ rows }));
  return { guard: new ReauthGuard({ query } as unknown as DbService, { reauthMinutes: 10 } as Config), query };
};
/** The guards Nest will run for a method: the class's first, then the method's own. */
const guardsOf = (controller: { prototype: object }, method: string): unknown[] => [
  ...((Reflect.getMetadata('__guards__', controller) as unknown[] | undefined) ?? []),
  ...((Reflect.getMetadata('__guards__', (controller.prototype as Record<string, object>)[method]) as unknown[] | undefined) ?? []),
];

describe('ReauthGuard', () => {
  it('lets a recent sign-in or re-check through, asking about this session of this person only', async () => {
    const { guard, query } = guardWith([{ recent: true }]);
    expect(await guard.canActivate(context(request))).toBe(true);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM sessions WHERE id = $1 AND user_id = $2'), ['s1', 'u1', 10]);
  });

  it('error: answers 403 reauth_required when the check is old, and when the session is not found', async () => {
    for (const rows of [[{ recent: false }], []]) {
      const error = await guardWith(rows).guard.canActivate(context(request)).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toEqual({ code: 'reauth_required', message: 'Please confirm it is you.' });
    }
  });
});

describe('who may call what', () => {
  it('puts the session and origin checks on every route of the new controller', () => {
    const guards = Reflect.getMetadata('__guards__', MeSessionsController) as unknown[];
    expect(guards).toContain(SessionGuard);
    expect(guards).toContain(ClientGuard);
  });

  it('puts the re-check on deleting a space, changing a role and removing a member, and not on the ones around them', () => {
    expect(guardsOf(SpacesController, 'remove')).toContain(ReauthGuard);
    expect(guardsOf(PeopleController, 'updateMember')).toContain(ReauthGuard);
    expect(guardsOf(PeopleController, 'removeMember')).toContain(ReauthGuard);
    expect(guardsOf(SpacesController, 'update')).not.toContain(ReauthGuard);
    expect(guardsOf(PeopleController, 'grant')).not.toContain(ReauthGuard);
  });
});
