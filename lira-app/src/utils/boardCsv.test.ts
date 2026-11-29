import { describe, expect, it } from 'vitest';
import { makeIssue } from '../test/factories';
import { issuesToCSV } from './boardCsv';

describe('issuesToCSV', () => {
  it('writes a header, then one quoted row per ticket with quotes doubled and labels joined', () => {
    const csv = issuesToCSV([makeIssue({ key: 'A-1', title: 'Say "hi"', labels: ['x', 'y'], assignee: 'VY' })]);
    const [head, row] = csv.split('\n');
    expect(head).toBe('Key,Title,Type,Status,Priority,Assignee,Labels,Due Date');
    expect(row).toBe('"A-1","Say ""hi""","task","todo","medium","VY","x; y",""');
  });

  it('is just the header with no tickets', () => {
    expect(issuesToCSV([])).toBe('Key,Title,Type,Status,Priority,Assignee,Labels,Due Date');
  });
});
