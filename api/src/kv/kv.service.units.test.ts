import { describe, expect, it } from 'vitest';
import type { AuditService } from '../audit/audit.service';
import type { DbService } from '../db/db.service';
import { MetricsService } from '../observability/metrics.service';
import type { Change, ChangesService } from '../realtime/changes.service';
import { KvService } from './kv.service';

interface Asked { text: string; params: unknown[] }

/** A database that runs a transaction's work against a recording connection, and can be told to fail on a statement. */
function fakes(failOn?: string) {
  const asked: Asked[] = [];
  const audited: string[] = [];
  const entries: unknown[] = [];
  const tx = {
    query: async (text: string, params: unknown[] = []) => {
      if (failOn && text.includes(failOn)) throw new Error('database down');
      asked.push({ text, params });
      return { rows: [], rowCount: 0 };
    },
  };
  const db = { transaction: async (work: (client: typeof tx) => Promise<unknown>) => work(tx) } as unknown as DbService;
  const audit = { record: async (entry: { action: string }) => { audited.push(entry.action); entries.push(entry); } } as unknown as AuditService;
  const metrics = new MetricsService();
  const published: unknown[] = [];
  const changes = { publish: async (orgId: string, change: Change) => { published.push({ orgId, change }); } } as unknown as ChangesService;
  return { service: new KvService(db, audit, metrics, changes), asked, audited, entries, metrics, published };
}

const ORG = 'org-1';
const USER = 'user-1';

describe('writing settings-style data', () => {
  it('deletes the entries set to null in one statement, and upserts the others for the right owner', async () => {
    const { service, asked } = fakes();
    await service.write(ORG, USER, { shared: { lira_a: '1', lira_b: null, lira_c: null }, mine: { lira_theme: 'dark' } }, '1.2.3.4');
    const deletes = asked.filter(a => a.text.startsWith('DELETE'));
    expect(deletes).toHaveLength(1);
    expect(deletes[0].params).toEqual([ORG, null, ['lira_b', 'lira_c']]);
    const inserts = asked.filter(a => a.text.includes('INSERT INTO kv_entries'));
    expect(inserts.map(i => i.params)).toEqual([[ORG, null, 'lira_a', '1', USER], [ORG, USER, 'lira_theme', 'dark', USER]]);
    expect(inserts[0].text).toContain('(org_id, key) WHERE owner_id IS NULL');
    expect(inserts[1].text).toContain('(org_id, owner_id, key) WHERE owner_id IS NOT NULL');
  });

  it('never sends a value as part of the SQL text, whatever the value holds', async () => {
    const { service, asked } = fakes();
    const hostile = "x'); DROP TABLE kv_entries;--";
    await service.write(ORG, USER, { mine: { lira_a: hostile } }, 'ip');
    expect(asked.every(a => !a.text.includes('DROP TABLE'))).toBe(true);
    expect(asked.some(a => a.params.includes(hostile))).toBe(true);
  });

  it('asks nothing of the tables for an empty side, deletes nothing when no entry is null, and still records who wrote', async () => {
    const { service, asked, audited } = fakes();
    await service.write(ORG, USER, { shared: {}, mine: { lira_a: 'x' } }, 'ip');
    expect(asked.filter(a => a.text.startsWith('DELETE'))).toEqual([]);
    expect(asked.filter(a => a.text.includes('INSERT INTO kv_entries'))).toHaveLength(1);
    expect(audited).toEqual(['kv.write']);
  });

  it('audits the names of the keys and never their values', async () => {
    const { service, entries } = fakes();
    await service.write(ORG, USER, { shared: { lira_a: 'a secret value' } }, 'ip');
    expect(JSON.stringify(entries)).toContain('lira_a');
    expect(JSON.stringify(entries)).not.toContain('a secret value');
  });

  it('fails the whole write when a statement fails: nothing is audited and no write is counted', async () => {
    const { service, audited, metrics } = fakes('INSERT INTO kv_entries');
    await expect(service.write(ORG, USER, { shared: { lira_a: '1' } }, 'ip')).rejects.toThrow('database down');
    expect(audited).toEqual([]);
    expect(metrics.render()).not.toContain('kv_writes_total');
  });

  it('fails before any insert when the delete fails, so a half-applied change is never audited', async () => {
    const { service, asked, audited } = fakes('DELETE FROM kv_entries');
    await expect(service.write(ORG, USER, { mine: { lira_a: null, lira_b: 'x' } }, 'ip')).rejects.toThrow('database down');
    expect(asked).toEqual([]);
    expect(audited).toEqual([]);
  });
});

describe('telling open pages', () => {
  it('says the shared settings changed, naming no key or value, once the write is saved', async () => {
    const { service, published } = fakes();
    await service.write(ORG, USER, { shared: { lira_a: 'a secret value' }, mine: { lira_theme: 'dark' } }, 'ip');
    expect(published).toEqual([{ orgId: ORG, change: { kind: 'settings', spaceId: null } }]);
  });

  it('says nothing for a person\'s own preferences, an empty shared side, or a write that failed', async () => {
    const quiet = fakes();
    await quiet.service.write(ORG, USER, { shared: {}, mine: { lira_theme: 'dark' } }, 'ip');
    expect(quiet.published).toEqual([]);
    const failing = fakes('INSERT INTO kv_entries');
    await expect(failing.service.write(ORG, USER, { shared: { lira_a: '1' } }, 'ip')).rejects.toThrow('database down');
    expect(failing.published).toEqual([]);
  });
});
