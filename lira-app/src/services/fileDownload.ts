import { downloadAddress } from './attachmentsApi';

/** Hosted edition: starts the download of a ticket file through a fresh short-lived address. Returns why it could not, or '' when it started. */
export async function startDownload(orgId: string, fileId: string): Promise<string> {
  const result = await downloadAddress(orgId, fileId);
  if (!result.ok) return result.message;
  window.location.assign(result.data.url);
  return '';
}
