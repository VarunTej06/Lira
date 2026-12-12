import { alertDialog, promptDialog } from '../components/common/dialogStore';
import { logout } from './authApi';
import { reauth } from './sessionsApi';
import { twoStepStatus } from './twoStepApi';
import { goTo } from '../utils/navigate';

const TRIES = 3;

/**
 * The dialog behind a `reauth_required` answer: asks for the app code when two-step sign-in is on, otherwise for the password, and
 * checks it with the server. A wrong answer asks again (up to three times); cancelling or running out of tries is a plain false.
 * An account that has only Google is sent to sign in again, since there is nothing to type.
 */
export async function askReauth(): Promise<boolean> {
  const status = await twoStepStatus();
  if (status.ok && !status.data.hasPassword && !status.data.enabled) { await signInAgain(); return false; }
  const byCode = status.ok && status.data.enabled;
  let note = '';
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    // Each answer decides whether to ask again, so the tries are one after the other on purpose.
    const typed = await promptDialog({
      title: 'Check that it is you',
      message: `${note}${byCode ? 'Type a current code from your authenticator app, or a recovery code, to go on.' : 'Type your password to go on.'}`,
      label: byCode ? 'Code' : 'Password',
      secret: !byCode,
      confirmLabel: 'Continue',
    });
    if (typed === null) return false;
    const outcome = await reauth(byCode ? { code: typed } : { password: typed });
    if (outcome.kind === 'ok') return true;
    if (outcome.kind === 'google') { await signInAgain(); return false; }
    note = `${outcome.message}\n`;
  }
  return false;
}

async function signInAgain(): Promise<void> {
  await alertDialog({ title: 'Sign in again', message: 'This account signs in with Google only, so the way to check it is you is to sign in with Google again.', confirmLabel: 'Sign in again' });
  await logout();
  goTo('/login');
}
