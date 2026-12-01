import { describe, expect, it } from 'vitest';
import {
  DirectorySchema, MAX_TEAMS, PersonSchema, TeamSchema, TeamsSchema, checkEmail, checkName, parseDirectory, parseIdList, parseTeams, schemaForTeamsKey,
} from './peopleSchema';

const ana = { key: 'ana', name: 'Ana Rao', email: 'ana@x.co' };

describe('person', () => {
  it('trims the name and lowercases the email', () => {
    expect(PersonSchema.parse({ key: 'ana', name: '  Ana Rao ', email: ' Ana@X.co ' })).toEqual(ana);
  });
  it('error: refuses a field it does not know, a bad email, a long name and a control character', () => {
    expect(PersonSchema.safeParse({ ...ana, admin: true }).success).toBe(false);
    expect(PersonSchema.safeParse({ ...ana, email: 'not-an-email' }).success).toBe(false);
    expect(PersonSchema.safeParse({ ...ana, name: 'x'.repeat(81) }).success).toBe(false);
    expect(PersonSchema.safeParse({ ...ana, name: 'Ana\u0007' }).success).toBe(false);
  });
  it('edge case: an empty name is allowed in the directory (a person from a ticket) but not in a form', () => {
    expect(PersonSchema.safeParse({ ...ana, name: '  ' }).success).toBe(true);
    expect(checkName('  ').success).toBe(false);
  });
  it('edge case: an empty email is allowed (stand-ups hold people whose email is not known yet) but an address over 254 characters is not', () => {
    expect(PersonSchema.safeParse({ ...ana, email: '' }).success).toBe(true);
    expect(PersonSchema.safeParse({ ...ana, email: `${'a'.repeat(250)}@x.co` }).success).toBe(false);
  });
  it('error: a key that would reach the prototype is refused', () => {
    expect(PersonSchema.safeParse({ ...ana, key: '__proto__' }).success).toBe(false);
    expect(PersonSchema.safeParse({ ...ana, key: 'constructor' }).success).toBe(false);
  });
});

describe('team and directory', () => {
  it('accepts a team of people and a directory stored under each person\'s key', () => {
    expect(TeamSchema.safeParse({ id: 't1', name: 'QA', memberKeys: ['ana'] }).success).toBe(true);
    expect(DirectorySchema.safeParse({ ana }).success).toBe(true);
  });
  it('error: refuses a directory entry stored under another key, and a team with an unknown field', () => {
    expect(DirectorySchema.safeParse({ bob: ana }).success).toBe(false);
    expect(TeamSchema.safeParse({ id: 't1', name: 'QA', memberKeys: [], extra: 1 }).success).toBe(false);
  });
  it('error: refuses more than the most teams', () => {
    const many = Array.from({ length: MAX_TEAMS + 1 }, (_, i) => ({ id: `t${i}`, name: 'T', memberKeys: [] }));
    expect(TeamsSchema.safeParse(many).success).toBe(false);
    expect(TeamsSchema.safeParse(many.slice(0, MAX_TEAMS)).success).toBe(true);
  });
});

describe('what a form field may hold', () => {
  it('returns the cleaned value', () => {
    expect(checkName(' Ana ')).toMatchObject({ success: true, data: 'Ana' });
    expect(checkEmail('A@B.co')).toMatchObject({ success: true, data: 'a@b.co' });
  });
  it('error: says what is wrong with an empty name and a bad address', () => {
    const n = checkName('');
    const e = checkEmail('nope');
    expect(n.success ? '' : n.error.issues[0]?.message).toBe('Enter a name');
    expect(e.success ? '' : e.error.issues[0]?.message).toBe('Enter a valid email address');
  });
});

describe('reading stored data', () => {
  it('keeps the good entries and drops the rest', () => {
    expect(parseDirectory({ ana, bad: { key: 'bad' }, other: { ...ana, key: 'x' } })).toEqual({ ana });
    expect(parseTeams([{ id: 'a', name: 'A', memberKeys: [] }, { id: 'a', name: 'Dup', memberKeys: [] }, 5])).toEqual([{ id: 'a', name: 'A', memberKeys: [] }]);
    expect(parseIdList(['a', 3, '', 'b'])).toEqual(['a', 'b']);
  });
  it('edge case: anything that is not the right shape reads as empty', () => {
    expect(parseDirectory(null)).toEqual({});
    expect(parseDirectory([ana])).toEqual({});
    expect(parseTeams({ id: 'a' })).toEqual([]);
    expect(parseIdList('a')).toEqual([]);
  });
  it('picks the schema by key, and none for a key that does not belong to teams', () => {
    expect(schemaForTeamsKey('lira_team_directory')).toBe(DirectorySchema);
    expect(schemaForTeamsKey('lira_teams')).toBe(TeamsSchema);
    expect(schemaForTeamsKey('lira_scope_team:space:1')).toBeDefined();
    expect(schemaForTeamsKey('lira_scope_teams:space:1')).toBeDefined();
    expect(schemaForTeamsKey('lira_theme')).toBeUndefined();
  });
});
