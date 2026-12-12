import type { AuthResult } from './authApi';
import { goTo } from '../utils/navigate';

/** Asks the person to prove who they are again; true when they did. The app registers it once (AppDialogs), so no caller builds a dialog. */
type Prompter = () => Promise<boolean>;

let prompter: Prompter | null = null;
let asking: Promise<boolean> | null = null;

export const setReauthPrompter = (next: Prompter | null): void => { prompter = next; };

/** One dialog at a time: calls that need the check while it is open wait for the same answer. */
function ask(): Promise<boolean> {
  if (!prompter) return Promise.resolve(false);
  asking ??= prompter().catch(() => false).finally(() => { asking = null; });
  return asking;
}

/**
 * Runs a request; when the server says the person must re-check (403 `reauth_required`), asks once and runs it one more time.
 * A cancelled or failed check returns the original answer, and a second `reauth_required` is returned as it is: never a loop.
 */
export async function withReauth<T>(run: () => Promise<AuthResult<T>>): Promise<AuthResult<T>> {
  const first = await run();
  if (first.ok || !first.reauthRequired) return first;
  return (await ask()) ? run() : first;
}

/** Paths whose 401 is an answer to what was typed (log-in, the re-check, the password change), not the end of a session. */
const OWN_401 = /^\/api\/(auth\/|me$|me\/reauth$|me\/password$)/;

/** A 401 anywhere else means the session ended (idle or signed out elsewhere): back to the log-in page, which says so. */
export function noteSessionEnded(path: string, result: AuthResult<unknown>): void {
  if (!result.ok && result.status === 401 && !OWN_401.test(path)) goTo('/login?ended=1');
}
