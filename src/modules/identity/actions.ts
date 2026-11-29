'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { sessionToken } from './request';
import { administer } from './admin';
import { revokeOtherEmployeeSessions } from './dashboard';
import { AccessError, InputError, userId } from './policy';
import { origin } from './google';

export async function changeAccess(previous: string, form: FormData) {
  void previous;
  if ((await headers()).get('origin') !== origin()) return 'Access denied.';
  const text = (key: string) => {
    const value = form.get(key);
    if (value !== null && typeof value !== 'string')
      throw new InputError('Invalid form value.');
    return value ?? '';
  };
  try {
    const token = await sessionToken();
    const reason = text('reason'),
      kind = text('kind');
    if (kind === 'approve') {
      await administer(
        token,
        {
          kind,
          input: {
            name: text('name'),
            email: text('email'),
            subject: text('subject'),
            department: text('department'),
            legacyId: text('legacyId'),
          },
        },
        reason,
      );
    } else if (kind === 'status') {
      const state = text('state');
      if (state !== 'active' && state !== 'suspended' && state !== 'inactive')
        throw new InputError('Unknown access state.');
      await administer(token, { kind, id: userId(text('id')), state }, reason);
    } else if (kind === 'role') {
      await administer(
        token,
        { kind, role: text('role'), name: text('name') },
        reason,
      );
    } else if (kind === 'membership' || kind === 'permission') {
      const operation = text('operation');
      if (!['grant', 'remove'].includes(operation))
        throw new InputError('Unknown operation.');
      const grant = operation === 'grant',
        role = text('role');
      await administer(
        token,
        kind === 'membership'
          ? { kind, grant, role, id: userId(text('id')) }
          : { kind, grant, role, permission: text('permission') },
        reason,
      );
    } else throw new InputError('Unknown operation.');
  } catch (error) {
    if (error instanceof AccessError || error instanceof InputError)
      return error.message;
    console.error('Administration operation failed', {
      correlationId: crypto.randomUUID(),
    });
    return 'Could not save this change. Check the values and try again.';
  }
  revalidatePath('/dashboard');
  revalidatePath('/administration/users');
  revalidatePath('/administration/roles');
  return 'Change saved.';
}

export async function revokeOtherSessions(previous: string) {
  void previous;
  if ((await headers()).get('origin') !== origin()) return 'Access denied.';
  try {
    const token = await sessionToken();
    const count = await revokeOtherEmployeeSessions(token);
    revalidatePath('/dashboard');
    return count > 0
      ? `Signed out ${count} other ${count === 1 ? 'session' : 'sessions'}.`
      : 'No other active sessions found.';
  } catch (error) {
    if (error instanceof AccessError) return error.message;
    console.error('Revoke other sessions failed', {
      correlationId: crypto.randomUUID(),
    });
    return 'Could not sign out other sessions. Please try again.';
  }
}
