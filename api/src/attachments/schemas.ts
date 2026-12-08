import { z } from 'zod';

export const MAX_BYTES = 25 * 1024 * 1024;

/**
 * The kinds of file that may be stored: pictures, PDF, plain data and common office files. A kind that a browser could run
 * as a page (HTML, SVG, scripts) is not on the list, so it can never be uploaded in the first place.
 */
export const ALLOWED_TYPES: readonly string[] = [
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/csv', 'text/markdown', 'application/json', 'application/zip',
  'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

/** Types a browser shows as a picture; only these are sent back with their own type, everything else as a plain download. */
export const IMAGE_TYPES: readonly string[] = ALLOWED_TYPES.filter(t => t.startsWith('image/'));

// No path characters, no control characters: the name is shown and downloaded, never used as a path (the stored path is made by the server).
const FILE_NAME = /^[^\\/\p{Cc}]+$/u;
const FILE_NAME_HINT = 'Use a file name of up to 255 characters, without slashes.';

/** File name endings of pages and scripts. A name like plan.html is refused even when the declared type looks harmless. */
const RUNNABLE_EXTENSION = /\.(?:html?|xhtml|svgz?|xml|js|mjs|cjs)$/i;

export const requestUploadSchema = z.strictObject({
  name: z.string().trim().max(255, FILE_NAME_HINT).regex(FILE_NAME, FILE_NAME_HINT),
  size: z.number().int().min(1, 'The file is empty.').max(MAX_BYTES, 'The file is larger than 25 MB.'),
  type: z.string().refine(t => ALLOWED_TYPES.includes(t), 'This kind of file is not allowed.'),
}).refine(f => !RUNNABLE_EXTENSION.test(f.name), { path: ['name'], message: 'This kind of file is not allowed.' });

export type RequestUpload = z.infer<typeof requestUploadSchema>;

/** What the scan function reports about one file. The route takes nothing else, so a caller cannot choose the status itself. */
export const scanResultSchema = z.strictObject({
  blobPath: z.string().min(1).max(1024),
  verdict: z.enum(['clean', 'malicious', 'failed']),
  eventId: z.string().min(1).max(200),
});

export type ScanResult = z.infer<typeof scanResultSchema>;

/** Where a file goes for each verdict. "failed" means the scan itself could not run, which is not the same as finding nothing. */
export const STATUS_FOR_VERDICT = { clean: 'clean', malicious: 'blocked', failed: 'scan_failed' } as const satisfies Record<ScanResult['verdict'], string>;
