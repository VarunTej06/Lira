import type { Repeatable } from './migrate';
import type { Column, Table } from './schemaDoc';

const cell = (text: string): string => text.replace(/\|/g, '\\|');

function columnNotes(c: Column): string {
  const notes = [c.primary ? 'primary key' : '', c.unique ? 'unique' : '', c.references ? `-> ${c.references.table}.${c.references.column}` : '', c.default ? `default ${c.default}` : '', c.check ? `check ${c.check}` : ''];
  return notes.filter(Boolean).join('; ');
}

/** The relationships between tables, as a Mermaid entity diagram: one line per foreign key, labelled with the column. */
export function erDiagram(tables: readonly Table[]): string {
  const lines = ['erDiagram'];
  for (const t of tables) for (const c of t.columns) if (c.references) lines.push(`  ${c.references.table} ||--o{ ${t.name} : "${c.name}"`);
  return lines.join('\n');
}

/** The tables a policy file protects with row-level security, as schema.table. */
export const protectedTables = (objects: readonly Repeatable[]): Set<string> =>
  new Set(objects.filter(o => o.name.startsWith('policies/')).flatMap(o => [...o.sql.matchAll(/CREATE POLICY \w+ ON (\w+\.\w+)/gi)].map(m => m[1])));

function renderTable(t: Table, guarded: Set<string>): string {
  const rows = t.columns.map(c => `| ${c.name} | ${cell(c.type)} | ${c.required ? 'yes' : 'no'} | ${cell(columnNotes(c))} |`);
  const privileges = Object.entries(t.privileges).map(([role, what]) => `${role}: ${what}`).join('; ');
  return [
    `### ${t.schema}.${t.name}`, '',
    t.purpose ? `${t.purpose}` : '', '',
    `Created in V${t.since}. ${privileges ? `Application role may: ${privileges}.` : 'No privilege is given to the application role.'}${guarded.has(`${t.schema}.${t.name}`) ? ' Row-level security: the application role sees only the rows of the organisation of the request.' : ''}`, '',
    '| Column | Type | Required | Notes |', '|---|---|---|---|', ...rows, '',
    ...(t.constraints.length ? ['Constraints:', ...t.constraints.map(c => `- \`${c}\``), ''] : []),
    ...(t.indexes.length ? ['Indexes:', ...t.indexes.map(i => `- \`${i}\``), ''] : []),
  ].filter((line, i, all) => !(line === '' && all[i - 1] === '')).join('\n');
}

/** The first comment of an object's file: what it is for. */
const purposeOf = (sql: string): string => sql.split(/\r?\n/).filter(l => l.startsWith('--')).map(l => l.replace(/^--\s?/, '')).join(' ').split(/(?<=\.)\s/)[0] ?? '';

function renderObjects(objects: readonly Repeatable[]): string[] {
  if (objects.length === 0) return [];
  return ['## Views, functions and procedures', '', 'One file each under `database/`, re-created whenever the file changes.', '', '| File | What it is for |', '|---|---|', ...objects.map(o => `| \`${o.name}\` | ${cell(purposeOf(o.sql))} |`), ''];
}

/** The whole description of the database as one Markdown page. Rebuilt from the database folder; a test fails when the saved copy is out of date. */
export function renderSchema(tables: readonly Table[], objects: readonly Repeatable[] = []): string {
  return [
    '# Database schema', '',
    '<!-- Generated from database/migrations, views, functions and procedures by `npm run schema-doc` in api/. Do not edit by hand: a test fails when this file is out of date. -->', '',
    `${tables.length} tables. Each is scoped to an organisation (\`org_id\`) unless it belongs to a person, a session or a team; the API filters every query by it.`, '',
    '## Relationships', '', '```mermaid', erDiagram(tables), '```', '',
    ...renderObjects(objects),
    '## Tables', '', ...tables.map(t => renderTable(t, protectedTables(objects))), '',
  ].join('\n');
}
