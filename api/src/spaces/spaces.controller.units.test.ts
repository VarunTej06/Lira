import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { AccessService } from '../access/access.service';
import type { AuthedRequest } from '../auth/session.guard';
import { SpacesController } from './spaces.controller';
import type { SpacesService } from './spaces.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const req = { me: { user: { id: 'u1' } }, ip: '10.0.0.1' } as unknown as AuthedRequest;

function build(refuse?: Error) {
  const calls: string[] = [];
  const access = { require: async (...args: unknown[]) => { calls.push(`require:${args.slice(2).join(':')}`); if (refuse) throw refuse; } } as unknown as AccessService;
  const spaces = { update: async (...args: unknown[]) => { calls.push(`update:${JSON.stringify(args.slice(1))}`); return { id: 7 }; } } as unknown as SpacesService;
  return { controller: new SpacesController(spaces, access), calls };
}

describe('changing a space through the controller', () => {
  it('checks Manage on that space first, then hands the checked body to the service with the person and address', async () => {
    const { controller, calls } = build();
    const result = await controller.update(ORG, 7, { version: 2, name: ' Renamed ' }, req);
    expect(result).toEqual({ id: 7 });
    expect(calls).toEqual(['require:space:7:manage', 'update:[7,"u1",{"version":2,"name":"Renamed"},"10.0.0.1"]']);
  });

  it('refuses a person without Manage, and never reaches the service', async () => {
    const { controller, calls } = build(new ForbiddenException());
    await expect(controller.update(ORG, 7, { version: 2, name: 'x' }, req)).rejects.toThrow(ForbiddenException);
    expect(calls.some(c => c.startsWith('update'))).toBe(false);
  });

  it('answers not found for a space the person cannot see, and never reaches the service', async () => {
    const { controller, calls } = build(new NotFoundException());
    await expect(controller.update(ORG, 7, { version: 2, name: 'x' }, req)).rejects.toThrow(NotFoundException);
    expect(calls.some(c => c.startsWith('update'))).toBe(false);
  });

  it('refuses a body with unknown fields, a changed key, or nothing to change, naming the fields', async () => {
    const { controller, calls } = build();
    for (const bad of [{ version: 1, org_id: 'other' }, { version: 1, key: 'NEW' }, { version: 1 }, { name: 'no version' }, 'text', null, undefined]) {
      await expect(controller.update(ORG, 7, bad, req), JSON.stringify(bad)).rejects.toThrow(BadRequestException);
    }
    expect(calls.some(c => c.startsWith('update'))).toBe(false);
  });

  it('falls back to "unknown" as the address when the request has none', async () => {
    const { controller, calls } = build();
    await controller.update(ORG, 7, { version: 1, icon: 'rocket' }, { me: { user: { id: 'u1' } } } as unknown as AuthedRequest);
    expect(calls.at(-1)).toContain('"unknown"');
  });
});
