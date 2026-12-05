import { useState } from 'react';
import { importWorkspace, previewImport, type ImportReport } from '../../services/hostedImport';
import { assigneeNamesOf, countOf, parseImportFiles, type ParsedImport } from '../../utils/importWorkspace';
import { readImportFiles } from '../../utils/importFiles';
import { reportError } from '../../utils/reportError';
import { BUTTON } from './teamsUi';

type Preview = Awaited<ReturnType<typeof previewImport>>;
/** `preview` is null when nothing usable was picked, so there was nothing to ask the server about. */
interface Picked { parsed: ParsedImport; refused: string[]; preview: Preview | null }

/** The lines of the preview that say what will not be imported, or will go somewhere already here. */
function previewNotes({ parsed, refused, preview }: Picked): string[] {
  const notes = [...refused, ...parsed.problems, ...parsed.ignored.map(i => `Not used: ${i}`)];
  if (!preview) return notes;
  if (!preview.ok) return [...notes, `Could not check what is already here: ${preview.message}`];
  if (preview.skipped.tickets) notes.push(`${preview.skipped.tickets} tickets skipped: already imported.`);
  if (preview.skipped.objects) notes.push(`${preview.skipped.objects} projects, roadmaps or dashboards skipped: already here.`);
  if (preview.into.length) notes.push(`Imported into the spaces already here: ${preview.into.join(', ')}.`);
  if (preview.editOnly.length) notes.push(`Not imported: ${preview.editOnly.join(', ')} already here, and importing into a space needs Manage on it. Ask an Owner or Admin.`);
  return notes;
}

/** Brings a workspace from the local edition into this organisation: choose its files or a zip of them, see what is in them, then import. */
export function ImportTab({ org }: { org: string }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);

  async function pick(list: FileList | null) {
    setReport(null);
    const { files, refused } = await readImportFiles(list ? Array.from(list) : []);
    if (!files.length) { setPicked(refused.length ? { parsed: parseImportFiles([]), refused, preview: null } : null); return; }
    const parsed = parseImportFiles(files);
    setPicked({ parsed, refused, preview: await previewImport(org, parsed.bundle) });
  }
  async function run() {
    if (!picked) return;
    setProgress([0, 1]);
    const result = await importWorkspace(org, picked.parsed.bundle, (done, total) => setProgress([done, total]));
    setProgress(null); setPicked(null); setReport(result);
  }
  const choose = (list: FileList | null) => { pick(list).catch(reportError('read the files to import')); };
  const counts = picked ? countOf(picked.parsed.bundle) : null;
  const names = picked ? assigneeNamesOf(picked.parsed.bundle) : [];

  return (
    <section aria-label="Import" className="space-y-4 text-ui">
      <p className="text-lira-muted">Bring in a workspace you kept in the local edition. Choose the <code>lira-workspace.json</code> file, the files of its <code>data</code> folder, or a zip of that folder (up to 50 MB, 200 MB unpacked). Spaces and tickets get new numbers and keys here; projects, roadmaps, dashboards and sprints come with them. A space whose key is already here, and that you manage, is imported into. Importing the same files again skips what is already here. Files attached to tickets are not imported. Nothing leaves your browser until you press Import.</p>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1">Files or a zip<input type="file" multiple accept=".json,.zip,application/json,application/zip" onChange={e => { choose(e.target.files); }} /></label>
        <label className="flex flex-col gap-1">Or a data folder<input type="file" multiple {...{ webkitdirectory: '' }} onChange={e => { choose(e.target.files); }} /></label>
      </div>
      {picked && counts && (
        <div role="status" className="border border-lira-border rounded-lg p-3 space-y-2">
          <p>Found <strong>{counts.spaces}</strong> spaces, <strong>{counts.tickets}</strong> tickets, <strong>{counts.projects}</strong> projects, <strong>{counts.roadmaps}</strong> roadmaps, <strong>{counts.dashboards}</strong> dashboards and <strong>{counts.sprints}</strong> sprint settings.</p>
          {names.length > 0 && <p className="text-lira-muted">{names.length} assignee names ({names.slice(0, 5).join(', ')}{names.length > 5 ? ', ...' : ''}) are matched to people of this organisation. A ticket whose assignee is not found, or is two people, is imported unassigned.</p>}
          {previewNotes(picked).map(line => <p key={line} className="text-lira-muted">{line}</p>)}
          <button type="button" disabled={progress !== null || !picked.preview?.ok || counts.spaces + counts.projects + counts.roadmaps + counts.dashboards + counts.sprints === 0} onClick={() => { run().catch(reportError('import the workspace')); }} className={BUTTON}>
            {progress ? `Importing ${progress[0]} of ${progress[1]}` : 'Import'}
          </button>
        </div>
      )}
      {report && (
        <div role="status" className="border border-lira-border rounded-lg p-3 space-y-1">
          <p className="font-bold">Imported {report.made.spaces} spaces, {report.made.tickets} tickets, {report.made.projects} projects, {report.made.roadmaps} roadmaps, {report.made.dashboards} dashboards and {report.made.sprints} sprint settings.</p>
          {report.skipped.tickets + report.skipped.objects > 0 && <p>{report.skipped.tickets} tickets skipped: already imported. {report.skipped.objects} projects, roadmaps or dashboards skipped: already here.</p>}
          {report.statusesMoved > 0 && <p>{report.statusesMoved} tickets had a status not used here and were given the closest one (or To Do).</p>}
          {report.unassigned.tickets > 0 && <p>{report.unassigned.tickets} tickets left unassigned: names not found in this organisation: {report.unassigned.names.join(', ')}.</p>}
          {report.problems.length > 0 && <p>{report.problems.length} things were not imported:</p>}
          <ul className="list-disc pl-5 text-lira-muted">{report.problems.slice(0, 30).map(p => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
