/** Longest a single file may take to reach storage. It is a safety net for a stalled link, not a limit on size (25 MB each). */
export const PUT_TIMEOUT_MS = 10 * 60 * 1000;

/** `status` is the storage's HTTP status, or 0 when nothing answered (offline, stalled, cancelled). */
export interface PutResult { ok: boolean; status: number }

/**
 * Sends the file to its upload address and reports real progress, which `fetch` cannot. The headers are the ones the API handed
 * out with the address; no cookie goes along (storage is another origin).
 */
export function putFile(url: string, headers: Record<string, string>, file: Blob, onProgress?: (percent: number) => void, timeoutMs = PUT_TIMEOUT_MS): Promise<PutResult> {
  return new Promise(resolve => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.timeout = timeoutMs;
    xhr.upload.onprogress = e => { if (e.lengthComputable && e.total > 0) onProgress?.(Math.min(100, (e.loaded / e.total) * 100)); };
    xhr.onload = () => { const ok = xhr.status >= 200 && xhr.status < 300; if (ok) onProgress?.(100); resolve({ ok, status: xhr.status }); };
    const gone = () => { resolve({ ok: false, status: 0 }); };
    xhr.onerror = gone; xhr.ontimeout = gone; xhr.onabort = gone;
    xhr.send(file);
  });
}
