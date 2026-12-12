import { Field, FormError } from '../public/AuthFields';
import { BUTTON } from '../teams/teamsUi';
import { MIN_PASSWORD } from '../../utils/authForm';
import { useChangePassword } from './useChangePassword';

/** Change the password: the current one as proof, then a new one. Every other device is signed out when it works. */
export function ChangePasswordSection({ onChanged }: { onChanged: () => void }) {
  const f = useChangePassword(onChanged);
  return (
    <section aria-label="Change password" className="space-y-2">
      <h3 className="font-bold">Change password</h3>
      <p className="text-lira-muted">Signs you out everywhere else. Accounts that sign in only with Google have no password to change.</p>
      <form onSubmit={e => { void f.submit(e); }} noValidate className="flex flex-col gap-3 max-w-sm">
        {f.errors.form && <FormError message={f.errors.form} />}
        <Field id="current-password" label="Current password" type="password" autoComplete="current-password" placeholder="Your current password" value={f.currentPassword} error={f.errors.currentPassword} onChange={f.setCurrent} />
        <Field id="new-password" label="New password" type="password" autoComplete="new-password" placeholder="Choose a new password" value={f.newPassword} error={f.errors.newPassword} hint={`At least ${MIN_PASSWORD} characters.`} onChange={f.setNew} />
        <div><button type="submit" disabled={f.busy} className={BUTTON}>{f.busy ? 'Saving' : 'Change password'}</button></div>
      </form>
    </section>
  );
}
