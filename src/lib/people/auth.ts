import 'server-only';
// Email + password auth for allowlisted people.
//  - register: allowlist check → service-role createUser (email_confirm: true, so no confirmation email) → sign in
//  - login: signInWithPassword through the cookie-bound server client
//  - resetPassword (organisers): sets a one-time temporary password the organiser hands over
// Supabase's own auth rate limits apply too; the limiter here stops a single browser hammering one email.
import { randomBytes } from 'node:crypto';
import { BreakerError } from '@/lib/breaker/service';
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE } from '@/lib/breaker/team';
import { DISABLED_MESSAGE, safeNext } from '@/lib/auth';
import { LIMITS, rateLimit } from '@/lib/rateLimit';
import { supabaseServer } from '@/lib/supabase/server';
import { isEmail, normEmail } from './model';
import { isCommonPassword } from './passwords';
import { peopleStore } from './store';

export const PASSWORD_MIN = 8;
/** bcrypt ignores bytes past 72. */
export const PASSWORD_MAX = 72;
/** Wrong email and wrong password look the same, so login can't be used to find who has an account. */
export const BAD_CREDENTIALS = 'Email or password is incorrect';

function requireSupabase(): void {
  if (!IS_SUPABASE) throw new BreakerError(409, 'mock', 'Mock mode: sign-in is off and everyone is the demo user.');
}

function checkCredentials(emailRaw: string, password: string): string {
  const email = normEmail(emailRaw);
  if (!isEmail(email)) throw new BreakerError(400, 'email', 'Enter your work email.');
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) throw new BreakerError(400, 'password', `Use a password of ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`);
  return email;
}

/** Where to go after signing in: onboarding first if the profile isn't finished. */
async function destination(userId: string, next: string | null): Promise<string> {
  const { data } = await serviceClient().from('profiles').select('onboarded').eq('user_id', userId).maybeSingle();
  const to = safeNext(next);
  return data?.onboarded ? to : `/onboarding?next=${encodeURIComponent(to)}`;
}

async function signIn(email: string, password: string, next: string | null): Promise<{ next: string }> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw new BreakerError(401, 'credentials', BAD_CREDENTIALS);
  return { next: await destination(data.user.id, next) };
}

export async function register(input: { email: string; password: string; next: string | null }, clientKey: string): Promise<{ next: string }> {
  requireSupabase();
  rateLimit(`register:${clientKey}`, LIMITS.register.max, LIMITS.register.windowMs);
  const email = checkCredentials(input.email, input.password);
  if (isCommonPassword(input.password)) throw new BreakerError(400, 'common_password', 'That password is too common. Pick something only you would use.');
  const person = await peopleStore().get(email);
  if (!person) throw new BreakerError(403, 'not_listed', 'This email isn’t on the AI Week list. Check the spelling, or ask an organiser to add you.');
  if (person.disabled) throw new BreakerError(403, 'disabled', DISABLED_MESSAGE);
  const { error } = await serviceClient().auth.admin.createUser({ email, password: input.password, email_confirm: true, user_metadata: { full_name: person.name } });
  if (error) {
    if (error.status === 422 || /already|exists|registered/i.test(error.message)) {
      throw new BreakerError(409, 'exists', 'You already have an account. Sign in instead, or ask an organiser to reset your password.');
    }
    throw new Error(`register: ${error.message}`);
  }
  return signIn(email, input.password, input.next);
}

export async function login(input: { email: string; password: string; next: string | null }, clientKey: string): Promise<{ next: string }> {
  requireSupabase();
  const email = normEmail(input.email);
  rateLimit(`login:${clientKey}:${email}`, LIMITS.login.max, LIMITS.login.windowMs);
  // Any malformed input gets the same answer as a wrong password.
  if (!isEmail(email) || input.password.length < 1 || input.password.length > PASSWORD_MAX) throw new BreakerError(401, 'credentials', BAD_CREDENTIALS);
  if ((await peopleStore().get(email))?.disabled) throw new BreakerError(401, 'credentials', BAD_CREDENTIALS); // Admin → People: disabled (auth ban too)
  return signIn(email, input.password, input.next);
}

/** Organisers: give someone a temporary password (shown once). */
export async function resetPassword(emailRaw: string): Promise<{ tempPassword: string }> {
  requireSupabase();
  const email = normEmail(emailRaw);
  const { data, error } = await serviceClient().from('profiles').select('user_id').eq('email', email).maybeSingle();
  if (error) throw new Error(`reset lookup: ${error.message}`);
  const userId = (data as { user_id: string | null } | null)?.user_id;
  if (!userId) throw new BreakerError(404, 'no_account', 'This person hasn’t registered yet, so there is no password to reset.');
  const tempPassword = randomBytes(9).toString('base64url'); // 12 characters
  const { error: e2 } = await serviceClient().auth.admin.updateUserById(userId, { password: tempPassword });
  if (e2) throw new Error(`reset: ${e2.message}`);
  return { tempPassword };
}
