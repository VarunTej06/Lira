import { describe, expect, it } from 'vitest';
import { closeSprintSchema, keySchema, patchSprintSchema, scopeSchema } from './schemas';

describe('sprint addresses', () => {
  it('accept a space number or all, and a month or a real start day', () => {
    for (const ok of ['all', '1', '42', '2147483647']) expect(scopeSchema.safeParse(ok).success, ok).toBe(true);
    for (const ok of ['2026-12', '2026-12-07', '2028-02-29']) expect(keySchema.safeParse(ok).success, ok).toBe(true);
  });

  it('refuse a bad scope or key: zero, signs, words, a month 13, a day that does not exist, a year-only key and an oversized number', () => {
    for (const bad of ['0', '-1', '01', 'ALL', 'x', '', '2147483648', '1e3']) expect(scopeSchema.safeParse(bad).success, bad).toBe(false);
    for (const bad of ['2026', '2026-13', '2026-00', '2026-02-30', '2027-02-29', '2026-1', '26-12', '2026-12-7', '../x', '2026-12-07-01']) expect(keySchema.safeParse(bad).success, bad).toBe(false);
  });
});

describe('the sprint update body', () => {
  it('accepts each field, and null to clear one', () => {
    const body = {
      version: 2, goal: 'Ship', capacity: 40, planned: true, spaceIds: [1, 2],
      retro: { wentWell: ['a'], didnt: [], actions: [{ text: 't', done: false }], savedAt: '2026-12-11T10:00:00Z' },
      def: { end: '2026-12-20', kind: 'weekly', name: 'Hardening' },
    };
    expect(patchSprintSchema.safeParse(body).success).toBe(true);
    expect(patchSprintSchema.safeParse({ goal: null, capacity: null, retro: null, spaceIds: null, def: null }).success).toBe(true);
  });

  it('refuses unknown fields and the fields only the server sets (closed time, closed by, deleted time, organisation, version below 1)', () => {
    for (const bad of [{ completedAt: '2026-12-11T10:00:00Z' }, { completedBy: 'someone' }, { deletedAt: '2026-12-11T10:00:00Z' }, { org_id: 'x' }, { scope: 'all' }, { version: 0 }, { version: 1.5 }]) {
      expect(patchSprintSchema.safeParse({ goal: 'x', ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('refuses an empty change, an oversized goal, a bad capacity and an oversized or malformed retro', () => {
    expect(patchSprintSchema.safeParse({}).success).toBe(false);
    expect(patchSprintSchema.safeParse({ version: 3 }).success).toBe(false);
    const retro = { wentWell: [], didnt: [], actions: [] };
    for (const bad of [{ goal: 'g'.repeat(501) }, { capacity: -1 }, { capacity: 100001 }, { capacity: 1.5 }, { retro: { ...retro, wentWell: Array(51).fill('a') } },
      { retro: { ...retro, didnt: ['x'.repeat(1001)] } }, { retro: { ...retro, extra: 1 } }, { retro: { wentWell: [] } }, { retro: { ...retro, actions: [{ text: 't' }] } },
      { retro: { ...retro, savedAt: 'yesterday' } }, { spaceIds: [1, 1] }, { spaceIds: [0] }, { spaceIds: Array.from({ length: 201 }, (_, i) => i + 1) },
      { def: { end: '2026-12-20' } }, { def: { end: '2026-12-20', kind: 'monthly' } }, { def: { end: '2026-02-30', kind: 'days' } }, { def: { end: '2026-12-20', kind: 'days', name: 'n'.repeat(81) } }]) {
      expect(patchSprintSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 80)).toBe(false);
    }
  });
});

describe('the close body', () => {
  it('needs a valid target sprint and nothing else', () => {
    expect(closeSprintSchema.safeParse({ target: '2027-01' }).success).toBe(true);
    for (const bad of [{}, { target: 'next' }, { target: '2027-01', moved: 3 }, { target: '2027-13' }]) expect(closeSprintSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
