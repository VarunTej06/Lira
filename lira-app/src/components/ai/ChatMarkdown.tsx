import type { ReactNode } from 'react';
import { withKeys } from '../../utils/listKeys';

/** **bold** and `code` inside a line. */
function formatInline(str: string): ReactNode {
  return withKeys(str.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)).map(({ key, item: part }) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={key} className="font-bold">{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={key} className="px-1 py-0.5 rounded bg-lira-blue-light text-lira-blue border border-lira-border font-mono text-3xs">{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

const isTableLine = (line: string) => line.trim().startsWith('|') && line.trim().endsWith('|');
const cells = (line: string) => line.trim().split('|').slice(1, -1).map(c => c.trim());

function Table({ rows }: { rows: string[][] }) {
  const [headers, ...rest] = rows;
  const body = rest.filter(r => !r.every(c => /^:?-+:?$/.test(c))); // drop the |---|---| line
  return (
    <div className="overflow-x-auto my-2 rounded-xl border border-gray-200 bg-white">
      <table className="min-w-full text-2xs divide-y divide-gray-200">
        <thead className="bg-gray-50/80 font-bold text-gray-700">
          <tr>{withKeys(headers).map(({ key, item: h }) => <th key={key} className="px-2 py-1 text-left font-semibold">{formatInline(h)}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {withKeys(body, r => r.join('|')).map(({ key: rowKey, item: row }) => (
            <tr key={rowKey} className="hover:bg-lira-blue-light/30 transition-colors">
              {withKeys(row).map(({ key, item: cell }) => <td key={key} className="px-2 py-1 text-gray-700">{formatInline(cell)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A small Markdown reader for chat messages: bold, code and tables. */
export function ChatMarkdown({ text }: { text: string }) {
  if (!(text.includes('|') && text.includes('\n|'))) {
    return <div className="space-y-1 font-sans leading-relaxed">{withKeys(text.split('\n')).map(({ key, item: line }) => <div key={key}>{formatInline(line)}</div>)}</div>;
  }

  // Lines of text, with each run of table lines turned into one table
  const blocks: ReactNode[] = [];
  let rows: string[][] = [];
  const flush = (key: string) => { if (rows.length) blocks.push(<Table key={key} rows={rows} />); rows = []; };
  for (const { key, item: line } of withKeys(text.split('\n'))) {
    if (isTableLine(line)) { rows.push(cells(line)); continue; }
    flush(`table-${key}`);
    if (line.trim()) blocks.push(<div key={key} className="my-0.5 leading-relaxed">{formatInline(line)}</div>);
  }
  flush('table-end');
  return <div className="space-y-0.5 font-sans">{blocks}</div>;
}
